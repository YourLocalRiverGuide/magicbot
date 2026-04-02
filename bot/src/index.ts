import {
  Client,
  GatewayIntentBits,
  Partials,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
  PermissionFlagsBits,
  type Attachment,
  type TextChannel,
  type ChatInputCommandInteraction,
  type GuildMember,
  type Guild,
  type ModalSubmitInteraction
} from 'discord.js';
import { config } from './config.js';
import { openDb } from './db.js';
import { lookupCardByName, getBestImageUrl, getRoughUsdPrice } from './scryfall.js';
import { assertTransition } from './tradeState.js';
import {
  isInCheckTradesChannel,
  isInNamedChannel,
  isInTradersHistoryChannel,
  requireCertifiedTrader,
  requireCertifiedTraderByUserId,
  resolveGuildTextChannelByName,
  resolveGuildTextChannelByNameFromGuild,
  resolveReceiptsChannel,
  safeEphemeralReply
} from './channels.js';
import { handleVerifyCommand } from './adminHandlers.js';

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err);
  process.exit(1);
});

function nowIso() {
  return new Date().toISOString();
}

function splitCardNames(input: string): string[] {
  return input
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 20);
}

type TradeRow = {
  id: number;
  guild_id: string;
  creator_user_id: string;
  fulfiller_user_id: string | null;
  listing_type: 'OUT' | 'IN';
  status: string;
  listing_channel_id: string | null;
  listing_message_id: string | null;
  listing_image_url?: string | null;
  ticket_channel_id?: string | null;
  accepted_offer_id: number | null;
  fulfiller_offer_image_url?: string | null;
  creator_method?: 'shipping' | 'pickup' | null;
  fulfiller_method?: 'shipping' | 'pickup' | null;
};

type UserRepRow = {
  guild_id: string;
  user_id: string;
  rep: number;
  updated_at: string;
};

function usdToCents(usd: number | undefined): number | null {
  if (usd == null) return null;
  if (!Number.isFinite(usd)) return null;
  return Math.round(usd * 100);
}

async function getUserRep(db: Awaited<typeof dbPromise>, guildId: string, userId: string): Promise<number> {
  const row = await db.get<UserRepRow>(
    'SELECT guild_id, user_id, rep, updated_at FROM user_reputation WHERE guild_id = ? AND user_id = ?',
    guildId,
    userId
  );
  return row?.rep ?? 0;
}

async function setUserRep(db: Awaited<typeof dbPromise>, guildId: string, userId: string, rep: number): Promise<void> {
  await db.run(
    `INSERT INTO user_reputation (guild_id, user_id, rep, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(guild_id, user_id)
     DO UPDATE SET rep = excluded.rep, updated_at = excluded.updated_at`,
    guildId,
    userId,
    rep,
    nowIso()
  );
}

async function enforceRepThresholds(args: {
  db: Awaited<typeof dbPromise>;
  guild: Guild;
  userId: string;
  rep: number;
  reason: string;
}): Promise<void> {
  const { guild, userId, rep, reason } = args;

  if (rep <= -10) {
    try {
      await guild.members.ban(userId, { reason: `Reputation <= -10. ${reason}` });
    } catch {
      // ignore
    }
    return;
  }

  if (rep <= -5) {
    try {
      const user = await client.users.fetch(userId);
      await user
        .send(
          `Warning: your trader reputation is now ${rep}. At -10 reputation you will be banned from ${guild.name}. Reason: ${reason}`
        )
        .catch(() => {});
    } catch {
      // ignore
    }
  }
}

async function addRep(args: {
  db: Awaited<typeof dbPromise>;
  guild: Guild;
  userId: string;
  delta: number;
  reason: string;
}): Promise<number> {
  const { db, guild, userId, delta, reason } = args;
  const current = await getUserRep(db, guild.id, userId);
  const next = current + delta;
  await setUserRep(db, guild.id, userId, next);
  await enforceRepThresholds({ db, guild, userId, rep: next, reason });
  return next;
}

async function ensureRulesAckMessage(guild: Guild): Promise<void> {
  try {
    const db = await dbPromise;
    const rulesChannel = await resolveGuildTextChannelByNameFromGuild(guild, config.RULES_CHANNEL_NAME);
    if (!rulesChannel) return;

    const metaMsg = await db.get<{ value: string }>("SELECT value FROM meta WHERE key = 'rules_ack_message_id'");
    const metaCh = await db.get<{ value: string }>("SELECT value FROM meta WHERE key = 'rules_ack_channel_id'");
    const messageId = metaMsg?.value;
    const channelId = metaCh?.value;

    if (messageId && channelId) {
      try {
        const ch = await guild.channels.fetch(channelId);
        if (ch && ch.type === ChannelType.GuildText) {
          const msg = await (ch as TextChannel).messages.fetch(messageId);
          if (msg) return;
        }
      } catch {
        // fallthrough
      }
    }

    const embed = new EmbedBuilder()
      .setTitle('Server Rules')
      .setDescription(
        `Read #${config.RULES_CHANNEL_NAME} and click the button below to confirm you understand the rules. ` +
          `Once confirmed, you'll receive the @${config.CERTIFIED_TRADERS_ROLE_NAME} role and gain access to trading channels.`
      )
      .setTimestamp(new Date());

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId('rulesAck').setLabel('I understand the rules').setStyle(ButtonStyle.Success)
    );

    const posted = await rulesChannel.send({ embeds: [embed], components: [row] });
    await db.run("INSERT OR REPLACE INTO meta (key, value) VALUES ('rules_ack_message_id', ?)", posted.id);
    await db.run("INSERT OR REPLACE INTO meta (key, value) VALUES ('rules_ack_channel_id', ?)", rulesChannel.id);
  } catch {
    // ignore
  }
}

async function postReceiptForTrade(db: Awaited<typeof dbPromise>, guild: Guild, tradeId: number): Promise<string> {
  const trade = await db.get<TradeRow & { receipt_number?: string | null; receipt_post_message_id?: string | null }>(
    'SELECT * FROM trades WHERE id = ? AND guild_id = ?',
    tradeId,
    guild.id
  );
  if (!trade) throw new Error('Trade not found.');

  if (trade.receipt_post_message_id) {
    return trade.receipt_number || `Trade #${tradeId}`;
  }

  const receiptsChannel = await resolveReceiptsChannel(guild);
  if (!receiptsChannel) {
    throw new Error(
      `Couldn't find receipts channel. Create #${config.RECEIPTS_CHANNEL_NAME} or set RECEIPTS_CHANNEL_ID in bot/.env.`
    );
  }

  const receiptNumber = String(tradeId);

  const creator = await client.users.fetch(trade.creator_user_id);
  const fulfiller = trade.fulfiller_user_id ? await client.users.fetch(trade.fulfiller_user_id) : null;

  const acceptedOffer = trade.accepted_offer_id
    ? await db.get<{ cash_cents: number }>('SELECT cash_cents FROM offers WHERE id = ?', trade.accepted_offer_id)
    : null;
  const cashCents = acceptedOffer?.cash_cents ?? 0;

  const tradeItems = (await db.all(
    'SELECT side, card_name, is_foil, condition, image_url, price_cents FROM trade_items WHERE trade_id = ? ORDER BY id ASC',
    tradeId
  )) as Array<{ side: string; card_name: string; is_foil: number; condition: string; image_url: string | null; price_cents: number | null }>;

  const offerItems = trade.accepted_offer_id
    ? ((await db.all(
        'SELECT side, card_name, is_foil, condition, image_url, price_cents FROM offer_items WHERE offer_id = ? ORDER BY id ASC',
        trade.accepted_offer_id
      )) as Array<{ side: string; card_name: string; is_foil: number; condition: string; image_url: string | null; price_cents: number | null }> )
    : [];

  const creatorValueCents = tradeItems.reduce((sum, it) => sum + (it.price_cents ?? 0), 0);
  const fulfillerValueCents = offerItems.reduce((sum, it) => sum + (it.price_cents ?? 0), 0);
  const creatorUnknownPrices = tradeItems.some((it) => it.price_cents == null);
  const fulfillerUnknownPrices = offerItems.some((it) => it.price_cents == null);

  const creatorList =
    tradeItems
      .map((it) => `- ${it.card_name}${it.is_foil ? ' (Foil)' : ''} [${it.condition}]`)
      .join('\n') ||
    '(none)';
  const fulfillerList =
    offerItems
      .map((it) => `- ${it.card_name}${it.is_foil ? ' (Foil)' : ''} [${it.condition}]`)
      .join('\n') ||
    '(none)';

  const embed = new EmbedBuilder()
    .setTitle(`Receipt #${receiptNumber}`)
    .addFields(
      { name: 'Trade', value: `#${tradeId}`, inline: true },
      { name: 'Creator', value: `${creator.tag} (<@${trade.creator_user_id}>)`, inline: true },
      { name: 'Fulfiller', value: fulfiller && trade.fulfiller_user_id ? `${fulfiller.tag} (<@${trade.fulfiller_user_id}>)` : '(none)', inline: true },
      {
        name: 'Delivery',
        value:
          trade.creator_method && trade.fulfiller_method
            ? trade.creator_method === trade.fulfiller_method
              ? trade.creator_method === 'pickup'
                ? 'Meet up'
                : 'Shipping'
              : 'Mixed'
            : `Creator: ${trade.creator_method ?? 'unknown'}\nFulfiller: ${trade.fulfiller_method ?? 'unknown'}`,
        inline: false
      },
      {
        name: 'Value at time of trade',
        value:
          `${creator.username}: $${(creatorValueCents / 100).toFixed(2)}${creatorUnknownPrices ? ' (some unknown)' : ''}\n` +
          `${fulfiller?.username ?? 'Fulfiller'}: $${(fulfillerValueCents / 100).toFixed(2)}${fulfillerUnknownPrices ? ' (some unknown)' : ''}`,
        inline: false
      },
      {
        name: 'Cash add-on',
        value: cashCents > 0 ? `+$${(cashCents / 100).toFixed(2)} (from fulfiller to creator)` : '$0.00',
        inline: false
      },
      { name: `${creator.username} sent`, value: creatorList, inline: false },
      { name: `${fulfiller?.username ?? 'Fulfiller'} sent`, value: fulfillerList, inline: false }
    )
    .setTimestamp(new Date());

  const posted = await receiptsChannel.send({ embeds: [embed] });

  await db.run(
    'UPDATE trades SET receipt_number = ?, receipt_post_message_id = ?, updated_at = ? WHERE id = ? AND guild_id = ?',
    receiptNumber,
    posted.id,
    nowIso(),
    tradeId,
    guild.id
  );

  try {
    await creator.send(`Receipt posted for Trade #${tradeId}: ${receiptNumber}`);
    if (fulfiller) await fulfiller.send(`Receipt posted for Trade #${tradeId}: ${receiptNumber}`);
  } catch {
    // ignore
  }

  return receiptNumber;
}

function buildOfferButtonRow(tradeId: number, enabled: boolean) {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`offer:${tradeId}`)
      .setLabel('Make Offer')
      .setStyle(ButtonStyle.Primary)
      .setDisabled(!enabled)
  );
}

async function updateTradeListingMessage(db: Awaited<typeof dbPromise>, guild: Guild, tradeId: number): Promise<void> {
  const trade = await db.get<TradeRow>('SELECT * FROM trades WHERE id = ? AND guild_id = ?', tradeId, guild.id);
  if (!trade || !trade.listing_channel_id || !trade.listing_message_id) return;

  try {
    const ch = await guild.channels.fetch(trade.listing_channel_id);
    if (!ch || ch.type !== ChannelType.GuildText) return;
    const msg = await (ch as TextChannel).messages.fetch(trade.listing_message_id);
    const embed = msg.embeds[0] ? EmbedBuilder.from(msg.embeds[0]) : new EmbedBuilder();
    embed.setTitle(`Trade #${tradeId} (${trade.listing_type})`);
    embed.setFooter({ text: `Status: ${trade.status}` });

    try {
      const rep = await getUserRep(db, guild.id, trade.creator_user_id);
      const existing = embed.data.fields ?? [];
      const filtered = existing.filter((f) => f.name !== 'Reputation');
      embed.setFields(
        ...filtered,
        {
          name: 'Reputation',
          value: `${rep}`,
          inline: true
        }
      );
    } catch {
      // ignore
    }

    if (trade.listing_image_url) {
      embed.setImage(trade.listing_image_url);
    }

    // Show fulfiller photo as a link (Discord embeds support one image).
    if (trade.fulfiller_offer_image_url) {
      const existing = embed.data.fields ?? [];
      const filtered = existing.filter((f) => f.name !== 'Fulfiller photo');
      embed.setFields(
        ...filtered,
        {
          name: 'Fulfiller photo',
          value: `[View photo](${trade.fulfiller_offer_image_url})`,
          inline: false
        }
      );
    }

    const row = buildOfferButtonRow(tradeId, trade.status === 'OPEN');
    await msg.edit({ embeds: [embed], components: [row] }).catch(() => {});
  } catch {
    // ignore
  }
}

async function resolveTicketsCategoryId(guild: Guild): Promise<string | null> {
  if (config.TICKETS_CATEGORY_ID) {
    try {
      const ch = await guild.channels.fetch(config.TICKETS_CATEGORY_ID);
      if (ch && ch.type === ChannelType.GuildCategory) return ch.id;
    } catch {
      // ignore
    }
  }
  try {
    const channels = await guild.channels.fetch();
    const match = channels.find(
      (c) =>
        !!c &&
        c.type === ChannelType.GuildCategory &&
        c.name.toLowerCase() === config.TICKETS_CATEGORY_NAME.toLowerCase()
    );
    return match?.id ?? null;
  } catch {
    return null;
  }
}

async function requireTicketChannel(
  interaction: ChatInputCommandInteraction,
  trade: TradeRow
): Promise<boolean> {
  // Before accept, there's no ticket yet.
  // However, if a ticket exists (we create one on offer), enforce using it.
  if (trade.status === 'OPEN' && !trade.ticket_channel_id) return true;

  // After accept, everything should happen in the ticket.
  if (!trade.ticket_channel_id) {
    await safeEphemeralReply(
      interaction,
      `This trade is missing its ticket channel. An admin needs to recreate it. (Trade #${trade.id})`
    );
    return false;
  }
  if (interaction.channelId !== trade.ticket_channel_id) {
    await safeEphemeralReply(
      interaction,
      `Use the trade ticket channel for this step: <#${trade.ticket_channel_id}>`
    );
    return false;
  }
  return true;
}

async function createTradeTicketChannel(db: Awaited<typeof dbPromise>, guild: Guild, trade: TradeRow, offererUserId: string): Promise<string | null> {
  if (trade.ticket_channel_id) return trade.ticket_channel_id;

  const categoryId = await resolveTicketsCategoryId(guild);
  const creator = await client.users.fetch(trade.creator_user_id);
  const offerer = await client.users.fetch(offererUserId);
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 16);
  const name = `trade-${String(trade.id).padStart(4, '0')}-${slug(creator.username)}-${slug(offerer.username)}`.slice(0, 95);

  try {
    const ch = await guild.channels.create({
      name,
      type: ChannelType.GuildText,
      parent: categoryId ?? undefined,
      permissionOverwrites: [
        {
          id: guild.roles.everyone.id,
          deny: [PermissionFlagsBits.ViewChannel]
        },
        {
          id: trade.creator_user_id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.AttachFiles
          ]
        },
        {
          id: offererUserId,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.AttachFiles
          ]
        },
        {
          id: config.ADMIN_USER_ID,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.AttachFiles,
            PermissionFlagsBits.ManageChannels
          ]
        }
      ]
    });

    await db.run(
      'UPDATE trades SET ticket_channel_id = ?, updated_at = ? WHERE id = ? AND guild_id = ?',
      ch.id,
      nowIso(),
      trade.id,
      guild.id
    );

    await ch.send(
      `Trade #${trade.id} ticket created. <@${trade.creator_user_id}> and <@${offererUserId}> can chat here and complete the trade steps.\n` +
        `Next: the fulfiller uploads a photo of what they're offering using /trade photo trade_id:${trade.id}. Then the creator verifies with /trade verify trade_id:${trade.id}.`
    );

    return ch.id;
  } catch {
    return null;
  }
}

async function createTradeTicketChannelNoDb(
  guild: Guild,
  tradeId: number,
  creatorUserId: string,
  offererUserId: string
): Promise<string | null> {
  const categoryId = await resolveTicketsCategoryId(guild);
  const creator = await client.users.fetch(creatorUserId);
  const offerer = await client.users.fetch(offererUserId);
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 16);
  const name = `trade-${String(tradeId).padStart(4, '0')}-${slug(creator.username)}-${slug(offerer.username)}`.slice(0, 95);

  try {
    const ch = await guild.channels.create({
      name,
      type: ChannelType.GuildText,
      parent: categoryId ?? undefined,
      permissionOverwrites: [
        {
          id: guild.roles.everyone.id,
          deny: [PermissionFlagsBits.ViewChannel]
        },
        {
          id: creatorUserId,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.AttachFiles
          ]
        },
        {
          id: offererUserId,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.AttachFiles
          ]
        },
        {
          id: config.ADMIN_USER_ID,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.AttachFiles,
            PermissionFlagsBits.ManageChannels
          ]
        }
      ]
    });

    await ch.send(
      `Trade #${tradeId} ticket created. <@${creatorUserId}> and <@${offererUserId}> can chat here and complete the trade steps.\n` +
        `Next: the fulfiller uploads a photo of what they're offering using /trade photo trade_id:${tradeId}. Then the creator verifies with /trade verify trade_id:${tradeId}.`
    );

    return ch.id;
  } catch {
    return null;
  }
}

async function notifyAdminTicketFailure(guild: Guild, tradeId: number): Promise<void> {
  if (config.TRADE_LOG_CHANNEL_ID) {
    try {
      const ch = await guild.channels.fetch(config.TRADE_LOG_CHANNEL_ID).catch(() => null);
      if (ch && ch.type === ChannelType.GuildText) {
        await (ch as TextChannel)
          .send(`Ticket creation failed for Trade #${tradeId}. The trade will be blocked until a ticket exists.`)
          .catch(() => {});
        return;
      }
    } catch {
      // ignore
    }
  }

  try {
    const admin = await client.users.fetch(config.ADMIN_USER_ID);
    await admin.send(`Ticket creation failed for Trade #${tradeId}. The trade will be blocked until a ticket exists.`);
  } catch {
    // ignore
  }
}

const lastOfferByUser = new Map<string, number>();
const OFFER_RATE_LIMIT_MS = 60_000;

async function createOfferForTrade(args: {
  db: Awaited<typeof dbPromise>;
  guild: Guild;
  tradeId: number;
  offerUserId: string;
  channelId: string | null;
  cardNames: string[];
  imageUrl?: string | null;
  photoLater?: boolean;
  condition: 'NM' | 'LP' | 'MP' | 'HP';
  foil: boolean;
  cashUsd: number;
}): Promise<{ offerId: number; dmWarning: string }> {
  const { db, guild, tradeId, offerUserId, channelId, cardNames, imageUrl, photoLater, condition, foil, cashUsd } = args;

  const trade = await db.get<TradeRow>('SELECT * FROM trades WHERE id = ? AND guild_id = ?', tradeId, guild.id);
  if (!trade) throw new Error('Trade not found.');
  if (trade.status !== 'OPEN') throw new Error(`Trade is not open for offers (status=${trade.status}).`);
  if (trade.creator_user_id === offerUserId) throw new Error('You cannot offer on your own trade.');
  if (!channelId) throw new Error('Offers must be made from the trade listing channel.');
  if (trade.listing_channel_id && channelId !== trade.listing_channel_id) throw new Error('Offers must be made from the trade listing channel.');

  // This bot currently supports one active offer at a time per trade so the ticket can be shared.
  // If you want multiple simultaneous offers, we can extend the DB to track ticket per-offer.
  const anyOpenOffer = await db.get<{ id: number }>(
    "SELECT id FROM offers WHERE trade_id = ? AND status = 'OPEN' LIMIT 1",
    tradeId
  );
  if (anyOpenOffer) {
    throw new Error(
      `This trade already has an active offer (#${anyOpenOffer.id}). Use the ticket to accept or decline it before new offers can be made.`
    );
  }

  const last = lastOfferByUser.get(offerUserId) ?? 0;
  if (Date.now() - last < OFFER_RATE_LIMIT_MS) {
    const secs = Math.ceil((OFFER_RATE_LIMIT_MS - (Date.now() - last)) / 1000);
    throw new Error(`Rate limit: wait ${secs}s before making another offer.`);
  }

  // Pre-validate Scryfall lookups before any DB writes.
  const resolvedCards: Array<{ card: Awaited<ReturnType<typeof lookupCardByName>>; imageUrl?: string; price?: number }> = [];
  for (const name of cardNames) {
    const card = await lookupCardByName(name);
    const imageUrl = getBestImageUrl(card);
    const price = getRoughUsdPrice(card, foil);
    resolvedCards.push({ card, imageUrl, price });
  }

  // Atomic insert to prevent race conditions.
  const createdAt = nowIso();
  let offerId: number | null = null;
  let displayLines: string[] = [];
  const cashCents = Math.round(cashUsd * 100);
  let dmWarning = '';

  await db.run('BEGIN IMMEDIATE');
  try {
    // If an existing offer exists, bail. (Also enforced by unique index.)
    const existing = await db.get<{ id: number }>(
      'SELECT id FROM offers WHERE trade_id = ? AND offer_user_id = ? LIMIT 1',
      tradeId,
      offerUserId
    );
    if (existing) {
      throw new Error('You have already made an offer on this trade.');
    }

    const offerResult = await db.run(
      `INSERT INTO offers (trade_id, offer_user_id, status, created_at, updated_at, cash_cents)
       VALUES (?, ?, 'OPEN', ?, ?, ?)`,
      tradeId,
      offerUserId,
      createdAt,
      createdAt,
      cashCents
    );
    offerId = offerResult.lastID as number;

    displayLines = [];
    for (const { card, imageUrl, price } of resolvedCards) {
      const priceText = price != null ? ` ~$${price.toFixed(2)}` : '';
      displayLines.push(`- ${card.name}${foil ? ' (Foil)' : ''} [${condition}]${priceText}`);

      await db.run(
        `INSERT INTO offer_items (offer_id, side, card_name, scryfall_id, image_url, price_cents, is_foil, condition)
         VALUES (?, 'offer_gives', ?, ?, ?, ?, ?, ?)`,
        offerId,
        card.name,
        card.id,
        imageUrl ?? null,
        usdToCents(price),
        foil ? 1 : 0,
        condition
      );
    }

    await db.run('COMMIT');
  } catch (e) {
    await db.run('ROLLBACK').catch(() => {});

    // If we hit the unique index, normalize the message.
    if (e instanceof Error && /idx_offers_trade_user|UNIQUE|constraint/i.test(e.message)) {
      throw new Error('You have already made an offer on this trade.');
    }
    throw e;
  }

  if (!offerId) throw new Error('Failed to create offer.');

  lastOfferByUser.set(offerUserId, Date.now());

  const embed = new EmbedBuilder()
    .setTitle(`Offer #${offerId} on Trade #${tradeId}`)
    .setDescription(`${displayLines.join('\n')}` + (cashUsd > 0 ? `\n\nCash: +$${cashUsd.toFixed(2)}` : ''))
    .setFooter({ text: 'Creator can accept with /trade accept trade_id:<id> (offer_id optional if only one offer)' })
    .setTimestamp(new Date());

  try {
    const creator = await client.users.fetch(trade.creator_user_id);
    await creator.send({
      content:
        `New offer on Trade #${tradeId} from <@${offerUserId}>. ` +
        `Offer ID: ${offerId}. Accept with /trade accept trade_id:${tradeId} offer_id:${offerId}`,
      embeds: [embed]
    });
  } catch {
    dmWarning = ' (Warning: could not DM the trade creator; they may have DMs disabled.)';
  }

  // Create ticket channel immediately so the two traders can chat.
  // Store ticket on the trade for now (single active offer model).
  try {
    if (!trade.ticket_channel_id) {
      const ticketId = await createTradeTicketChannel(db, guild, trade, offerUserId);
      if (ticketId) {
        await db.run(
          'UPDATE trades SET ticket_channel_id = ?, updated_at = ? WHERE id = ? AND guild_id = ?',
          ticketId,
          nowIso(),
          tradeId,
          guild.id
        );

        const ch = await guild.channels.fetch(ticketId).catch(() => null);
        if (ch && ch.type === ChannelType.GuildText) {
          const ticket = ch as TextChannel;
          const modeText = trade.listing_type === 'IN'
            ? `Trade IN: <@${trade.creator_user_id}> requested cards. <@${offerUserId}> is offering to provide them.`
            : `Trade OUT: <@${trade.creator_user_id}> is offering cards. <@${offerUserId}> is offering to trade for them.`;

          await ticket.send(
            `${modeText}\n` +
              `Next steps:\n` +
              `- Discuss what the trade-back will be.\n` +
              (trade.listing_type === 'IN'
                ? `- <@${trade.creator_user_id}>: use /trade accept-with trade_id:${tradeId} offer_id:${offerId} cards:<your cards> (optional image)\n`
                : `- <@${trade.creator_user_id}>: use /trade accept trade_id:${tradeId} offer_id:${offerId} when ready\n`) +
              `- Photos: upload with /trade photo trade_id:${tradeId} (attach image).\n`
          );

          if (!photoLater && imageUrl) {
            const imgEmbed = new EmbedBuilder()
              .setTitle(`Offer photo for Trade #${tradeId}`)
              .setDescription(`Uploaded by <@${offerUserId}>`) 
              .setImage(imageUrl)
              .setTimestamp(new Date());
            await ticket.send({ embeds: [imgEmbed] });
          } else {
            await ticket.send(`Offerer will send a photo later in this ticket.`);
          }
        }
      }
    }
  } catch {
    // ignore ticket creation failures here; accept flow will still try again later.
  }

  return { offerId, dmWarning };
}

async function deleteTradeById(db: Awaited<typeof dbPromise>, trade: TradeRow): Promise<void> {
  if (trade.listing_channel_id && trade.listing_message_id) {
    try {
      const ch = await client.channels.fetch(trade.listing_channel_id);
      if (ch && ch.type === ChannelType.GuildText) {
        const msg = await (ch as TextChannel).messages.fetch(trade.listing_message_id);
        await msg.delete().catch(() => {});
      }
    } catch {
      // ignore
    }
  }

  await db.run('DELETE FROM trades WHERE id = ? AND guild_id = ?', trade.id, trade.guild_id);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.DirectMessages
  ],
  partials: [Partials.Channel]
});

const dbPromise = openDb(config.DB_PATH).catch((e) => {
  console.error('Failed to open DB:', e);
  process.exit(1);
});

client.once('ready', () => {
  console.log(`Logged in as ${client.user?.tag}`);

  // Post rules acknowledgement button once per guild.
  const g = client.guilds.cache.get(config.GUILD_ID);
  if (g) {
    void ensureRulesAckMessage(g);
  }

  setInterval(async () => {
    try {
      const db = await dbPromise;
      const cutoff = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
      const stale = (await db.all(
        "SELECT * FROM trades WHERE status = 'OPEN' AND created_at < ?",
        cutoff
      )) as TradeRow[];

      for (const t of stale) {
        assertTransition('OPEN', 'EXPIRED');
        await db.run("UPDATE trades SET status = 'EXPIRED', updated_at = ? WHERE id = ? AND guild_id = ?", nowIso(), t.id, t.guild_id);
        try {
          const guild = await client.guilds.fetch(t.guild_id);
          await updateTradeListingMessage(db, guild, t.id);
        } catch {
          // ignore
        }
      }

    } catch {
      // ignore
    }
  }, 60 * 60 * 1000);
});

client.on('interactionCreate', async (interaction) => {
  if (interaction.isButton()) {
    try {
      if (interaction.customId === 'rulesAck') {
        if (!interaction.inGuild() || !interaction.guild) {
          await interaction.reply({ content: 'This button can only be used in a server.', ephemeral: true });
          return;
        }

        const member = interaction.member as GuildMember | null;
        if (!member) {
          await interaction.reply({ content: 'Could not resolve your member record.', ephemeral: true });
          return;
        }

        const role = config.CERTIFIED_TRADERS_ROLE_ID
          ? interaction.guild.roles.cache.get(config.CERTIFIED_TRADERS_ROLE_ID) ?? null
          : interaction.guild.roles.cache.find((r) => r.name === config.CERTIFIED_TRADERS_ROLE_NAME) ?? null;
        if (!role) {
          await interaction.reply({
            content: `Role @${config.CERTIFIED_TRADERS_ROLE_NAME} not found. Ask an admin to create it.`,
            ephemeral: true
          });
          return;
        }

        if (member.roles.cache.has(role.id)) {
          await interaction.reply({ content: 'You already have access.', ephemeral: true });
          return;
        }

        try {
          await member.roles.add(role);
          await interaction.reply({
            content: `You're all set. You now have @${config.CERTIFIED_TRADERS_ROLE_NAME}.`,
            ephemeral: true
          });
        } catch {
          await interaction.reply({ content: 'Failed to grant role. Ask an admin to check my permissions.', ephemeral: true });
        }
        return;
      }

      if (interaction.customId.startsWith('creatorVerify:')) {
        if (!interaction.inGuild() || !interaction.guild) {
          await interaction.reply({ content: 'This action can only be used in a server.', ephemeral: true });
          return;
        }

        const tradeIdStr = interaction.customId.split(':')[1];
        const tradeId = Number(tradeIdStr);
        if (!Number.isFinite(tradeId)) {
          await interaction.reply({ content: 'Invalid trade id.', ephemeral: true });
          return;
        }

        await interaction.deferReply({ ephemeral: true });
        const db = await dbPromise;
        const trade = await db.get<TradeRow>('SELECT * FROM trades WHERE id = ? AND guild_id = ?', tradeId, interaction.guildId);
        if (!trade) {
          await interaction.editReply({ content: 'Trade not found.' });
          return;
        }
        if (trade.creator_user_id !== interaction.user.id) {
          await interaction.editReply({ content: 'Only the trade creator can verify the fulfiller photo.' });
          return;
        }
        if (!(await requireTicketChannel(interaction as unknown as ChatInputCommandInteraction, trade))) return;
        if (!trade.fulfiller_user_id || !trade.fulfiller_offer_image_url) {
          await interaction.editReply({ content: 'No fulfiller photo has been uploaded yet.' });
          return;
        }
        if (trade.status !== 'PENDING_PHOTOS') {
          await interaction.editReply({ content: `Trade is not awaiting fulfiller verification (status=${trade.status}).` });
          return;
        }

        assertTransition(trade.status, 'VERIFIED');
        await db.run(`UPDATE trades SET status = 'VERIFIED', updated_at = ? WHERE id = ? AND guild_id = ?`, nowIso(), tradeId, interaction.guildId);
        await updateTradeListingMessage(db, interaction.guild, tradeId);

        try {
          const fulfiller = await client.users.fetch(trade.fulfiller_user_id);
          await fulfiller.send(`Trade #${tradeId}: your offered card photo was verified by the trade creator.`).catch(() => {});
        } catch {
          // ignore
        }

        await interaction.editReply({ content: `Verified fulfiller photo for Trade #${tradeId}.` });
        return;
      }

      if (interaction.customId.startsWith('offer:')) {
        const tradeIdStr = interaction.customId.split(':')[1];
        const tradeId = Number(tradeIdStr);
        if (!Number.isFinite(tradeId)) {
          await interaction.reply({ content: 'Invalid trade id.', ephemeral: true });
          return;
        }
        const modal = new ModalBuilder().setCustomId(`offerModal:${tradeId}`).setTitle(`Make Offer (Trade #${tradeId})`);

        const cards = new TextInputBuilder()
          .setCustomId('cards')
          .setLabel('Cards you offer (comma-separated)')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true);

        const condition = new TextInputBuilder()
          .setCustomId('condition')
          .setLabel('Condition: NM / LP / MP / HP')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setValue('NM');

        const foil = new TextInputBuilder()
          .setCustomId('foil')
          .setLabel('Foil? true/false (applies to all cards)')
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setValue('false');

        const cash = new TextInputBuilder()
          .setCustomId('cash')
          .setLabel('Cash add-on USD (0-20, optional)')
          .setStyle(TextInputStyle.Short)
          .setRequired(false);

        modal.addComponents(
          new ActionRowBuilder<TextInputBuilder>().addComponents(cards),
          new ActionRowBuilder<TextInputBuilder>().addComponents(condition),
          new ActionRowBuilder<TextInputBuilder>().addComponents(foil),
          new ActionRowBuilder<TextInputBuilder>().addComponents(cash)
        );

        await interaction.showModal(modal);
      }
    } catch (e) {
      console.error(e);
    }
    return;
  }

  if (interaction.isModalSubmit()) {
    try {
      if (!interaction.customId.startsWith('offerModal:')) return;
      if (!interaction.inGuild() || !interaction.guild) {
        await interaction.reply({ content: 'This action can only be used in a server.', ephemeral: true });
        return;
      }

      const tradeIdStr = interaction.customId.split(':')[1];
      const tradeId = Number(tradeIdStr);
      if (!Number.isFinite(tradeId)) {
        await interaction.reply({ content: 'Invalid trade id.', ephemeral: true });
        return;
      }

      const hasRole = await requireCertifiedTraderByUserId(interaction.guild, interaction.user.id);
      if (!hasRole) {
        await interaction.reply({
          content: `You must have the @${config.CERTIFIED_TRADERS_ROLE_NAME} role to use trading commands.`,
          ephemeral: true
        });
        return;
      }

      await interaction.deferReply({ ephemeral: true });

      const cardNames = splitCardNames(interaction.fields.getTextInputValue('cards'));
      const conditionRaw = interaction.fields.getTextInputValue('condition').trim().toUpperCase();
      if (!['NM', 'LP', 'MP', 'HP'].includes(conditionRaw)) {
        await interaction.editReply({ content: 'Condition must be one of: NM, LP, MP, HP.' });
        return;
      }
      const condition = conditionRaw as 'NM' | 'LP' | 'MP' | 'HP';

      const foilRaw = interaction.fields.getTextInputValue('foil')?.trim().toLowerCase();
      const foil = foilRaw === 'true' || foilRaw === 'yes' || foilRaw === '1';

      const cashRaw = interaction.fields.getTextInputValue('cash')?.trim();
      const cashUsd = cashRaw ? Number(cashRaw) : 0;
      if (!Number.isFinite(cashUsd) || cashUsd < 0 || cashUsd > 20) {
        await interaction.editReply({ content: 'Cash add-on must be between 0 and 20 USD.' });
        return;
      }

      const db = await dbPromise;
      const { offerId, dmWarning } = await createOfferForTrade({
        db,
        guild: interaction.guild!,
        tradeId,
        offerUserId: interaction.user.id,
        channelId: interaction.channelId,
        cardNames,
        condition,
        foil,
        cashUsd
      });

      await interaction.editReply({ content: `Offer #${offerId} submitted for Trade #${tradeId}.${dmWarning}` });
    } catch (e) {
      console.error(e);
      if (interaction.isRepliable()) {
        const msg = e instanceof Error ? e.message : 'Unknown error';
        if (interaction.deferred || interaction.replied) {
          await interaction.followUp({ content: `Error: ${msg}`, ephemeral: true });
        } else {
          await interaction.reply({ content: `Error: ${msg}`, ephemeral: true });
        }
      }
    }
    return;
  }

  if (!interaction.isChatInputCommand()) return;

  try {
    if (interaction.commandName === 'trade') {
      await handleTrade(interaction);
      return;
    }
    if (interaction.commandName === 'verify') {
      await handleVerify(interaction);
      return;
    }
    if (interaction.commandName === 'rep') {
      if (!interaction.inGuild() || !interaction.guild) {
        await interaction.reply({ content: 'This command can only be used in a server.', ephemeral: true });
        return;
      }

      await interaction.deferReply({ ephemeral: true });
      const target = interaction.options.getUser('user', false) ?? interaction.user;
      const db = await dbPromise;
      const rep = await getUserRep(db, interaction.guildId, target.id);
      await interaction.editReply({ content: `${target.username}'s reputation: ${rep}` });
      return;
    }
  } catch (e) {
    console.error('interaction error', e);
    try {
      if (interaction.isRepliable()) {
        await interaction.reply({ content: 'Something went wrong.', ephemeral: true });
      }
    } catch {
      // ignore
    }
  }
});

async function handleTrade(interaction: ChatInputCommandInteraction) {
  const sub = interaction.options.getSubcommand();
  if (sub === 'create') {
    if (!(await requireCertifiedTrader(interaction))) return;

    if (!interaction.inGuild()) {
      await interaction.reply({ content: 'This command can only be used in a server.', ephemeral: true });
      return;
    }

    const listingType = interaction.options.getString('type', true) as 'OUT' | 'IN';

    const listingAttachment = interaction.options.getAttachment('image', false) as Attachment | null;
    if (listingType === 'OUT') {
      if (!listingAttachment?.url) {
        await interaction.reply({
          content: 'OUT trades require an image. Re-run /trade create and attach a photo using the image option.',
          ephemeral: true
        });
        return;
      }
    }

    // Limit open trades per creator: 3 until they complete 10 trades, then 5.
    const db = await dbPromise;
    const completed = await db.get<{ c: number }>(
      "SELECT COUNT(*) as c FROM trades WHERE creator_user_id = ? AND status = 'DONE'",
      interaction.user.id
    );
    const cap = (completed?.c ?? 0) >= 10 ? 5 : 3;
    const openCount = await db.get<{ c: number }>(
      "SELECT COUNT(*) as c FROM trades WHERE creator_user_id = ? AND status = 'OPEN'",
      interaction.user.id
    );
    if ((openCount?.c ?? 0) >= cap) {
      await interaction.reply({
        content: `You have reached the limit of ${cap} open trades. Complete more trades to increase your limit.`,
        ephemeral: true
      });
      return;
    }

    const requiredChannelName = listingType === 'OUT' ? config.TRADING_OUT_CHANNEL_NAME : config.TRADING_IN_CHANNEL_NAME;
    if (!isInNamedChannel(interaction, requiredChannelName)) {
      await interaction.reply({
        content: `Create ${listingType} trades in #${requiredChannelName}.`,
        ephemeral: true
      });
      return;
    }

    const cardNames = splitCardNames(interaction.options.getString('cards', true));
    const condition = interaction.options.getString('condition', true) as 'NM' | 'LP' | 'MP' | 'HP';
    const foil = interaction.options.getBoolean('foil') ?? false;

    // Pre-validate Scryfall lookups before any DB writes.
    const resolvedCards: Array<{ card: Awaited<ReturnType<typeof lookupCardByName>>; imageUrl?: string; price?: number }> = [];
    try {
      for (const name of cardNames) {
        const card = await lookupCardByName(name);
        const imageUrl = getBestImageUrl(card);
        const price = getRoughUsdPrice(card, foil);
        resolvedCards.push({ card, imageUrl, price });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unknown error';
      await interaction.reply({ content: `Error: ${msg}`, ephemeral: true });
      return;
    }

    const createdAt = nowIso();

    let tradeId: number;
    const displayLines: string[] = [];
    let firstImageUrl: string | undefined;

    await db.run('BEGIN IMMEDIATE');
    try {
      const result = await db.run(
        `INSERT INTO trades (guild_id, creator_user_id, listing_type, status, created_at, updated_at)
         VALUES (?, ?, ?, 'OPEN', ?, ?)` ,
        interaction.guildId,
        interaction.user.id,
        listingType,
        createdAt,
        createdAt
      );

      tradeId = result.lastID as number;

      for (const { card, imageUrl, price } of resolvedCards) {
        if (!firstImageUrl && imageUrl) firstImageUrl = imageUrl;

      const priceText = price != null ? ` ~$${price.toFixed(2)}` : '';
      displayLines.push(`- ${card.name}${foil ? ' (Foil)' : ''} [${condition}]${priceText}`);

      await db.run(
        `INSERT INTO trade_items (trade_id, side, card_name, scryfall_id, image_url, price_cents, is_foil, condition)
         VALUES (?, 'creator', ?, ?, ?, ?, ?, ?)` ,
        tradeId,
        card.name,
        card.id,
        imageUrl ?? null,
        usdToCents(price),
        foil ? 1 : 0,
        condition
      );
      }

      await db.run('COMMIT');
    } catch (e) {
      await db.run('ROLLBACK').catch(() => {});
      throw e;
    }

    // Save listing image URL (required for OUT).
    const listingImageUrl = listingAttachment?.url ?? null;
    if (listingImageUrl) {
      await db.run(
        `UPDATE trades SET listing_image_url = ?, updated_at = ? WHERE id = ? AND guild_id = ?`,
        listingImageUrl,
        nowIso(),
        tradeId,
        interaction.guildId
      );
    }

    const embed = new EmbedBuilder()
      .setTitle(`Trade #${tradeId} created (${listingType})`)
      .setDescription(displayLines.join('\n'))
      .setFooter({ text: 'Use /trade offer trade_id:<id> to submit an offer.' })
      .setTimestamp(new Date());

    try {
      const rep = await getUserRep(db, interaction.guildId, interaction.user.id);
      embed.addFields({ name: 'Reputation', value: `${rep}`, inline: true });
    } catch {
      // ignore
    }

    // Listing image has priority; otherwise fallback to first Scryfall image.
    if (listingImageUrl) embed.setImage(listingImageUrl);
    else if (firstImageUrl) embed.setImage(firstImageUrl);

    const row = buildOfferButtonRow(tradeId, true);

    const targetChannelName = listingType === 'OUT' ? config.TRADING_OUT_CHANNEL_NAME : config.TRADING_IN_CHANNEL_NAME;
    const targetChannel = await resolveGuildTextChannelByName(interaction, targetChannelName);
    if (!targetChannel) {
      await interaction.reply({
        content: `Couldn't find #${targetChannelName}. Create that channel (or update TRADING_OUT_CHANNEL_NAME/TRADING_IN_CHANNEL_NAME) and try again.` ,
        ephemeral: true
      });
      return;
    }

    const posted = await targetChannel.send({ embeds: [embed], components: [row] });

    await db.run(
      `UPDATE trades
       SET listing_channel_id = ?, listing_message_id = ?, updated_at = ?
       WHERE id = ?`,
      posted.channelId,
      posted.id,
      nowIso(),
      tradeId
    );

    await interaction.reply({
      content: `Trade #${tradeId} posted in ${targetChannel}.` ,
      ephemeral: true
    });
    return;
  }

  if (sub === 'my-open') {
    if (!interaction.inGuild() || !interaction.guild) {
      await interaction.reply({ content: 'This command can only be used in a server.', ephemeral: true });
      return;
    }

    if (!isInCheckTradesChannel(interaction)) {
      await interaction.reply({
        content: `Use this command in #${config.CHECK_TRADES_CHANNEL_NAME}.`,
        ephemeral: true
      });
      return;
    }

    await interaction.deferReply({ ephemeral: true });

    const db = await dbPromise;
    const rows = (await db.all(
      `SELECT id, listing_type, status, creator_user_id, fulfiller_user_id, ticket_channel_id
       FROM trades
       WHERE guild_id = ?
         AND (creator_user_id = ? OR fulfiller_user_id = ?)
         AND status NOT IN ('DONE', 'CANCELLED')
       ORDER BY id DESC
       LIMIT 25`,
      interaction.guildId,
      interaction.user.id,
      interaction.user.id
    )) as Array<{
      id: number;
      listing_type: 'OUT' | 'IN';
      status: string;
      creator_user_id: string;
      fulfiller_user_id: string | null;
      ticket_channel_id: string | null;
    }>;

    if (rows.length === 0) {
      await interaction.editReply({ content: 'You have no active trades right now.' });
      return;
    }

    const lines = rows.map((t) => {
      const role = t.creator_user_id === interaction.user.id ? 'Creator' : 'Fulfiller';
      const ticket = t.ticket_channel_id ? ` <#${t.ticket_channel_id}>` : '';
      return `- #${t.id} (${role}, ${t.listing_type}) status=${t.status}${ticket}`;
    });

    await interaction.editReply({
      content: `Your active trades (max 25):\n${lines.join('\n')}\n\nTip: use /trade view trade_id:<id> in the ticket for details.`
    });
    return;
  }

  if (sub === 'offer') {
    if (!(await requireCertifiedTrader(interaction))) return;

    if (!interaction.inGuild() || !interaction.guild) {
      await interaction.reply({ content: 'This command can only be used in a server.', ephemeral: true });
      return;
    }

    const tradeId = interaction.options.getInteger('trade_id', true);
    const cardNames = splitCardNames(interaction.options.getString('cards', true));
    const attachment = interaction.options.getAttachment('image', false) as Attachment | null;
    const photoLater = interaction.options.getBoolean('photo_later') ?? false;
    const condition = interaction.options.getString('condition', true) as 'NM' | 'LP' | 'MP' | 'HP';
    const foil = interaction.options.getBoolean('foil') ?? false;
    const cashUsd = interaction.options.getNumber('cash') ?? 0;
    if (cashUsd < 0 || cashUsd > 20) {
      await interaction.reply({ content: 'Cash add-on must be between 0 and 20 USD.', ephemeral: true });
      return;
    }

    const db = await dbPromise;
    try {
      const { offerId, dmWarning } = await createOfferForTrade({
        db,
        guild: interaction.guild!,
        tradeId,
        offerUserId: interaction.user.id,
        channelId: interaction.channelId,
        cardNames,
        imageUrl: attachment?.url ?? null,
        photoLater,
        condition,
        foil,
        cashUsd
      });
      await interaction.reply({ content: `Offer #${offerId} submitted for Trade #${tradeId}.${dmWarning}`, ephemeral: true });
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unknown error';
      await interaction.reply({ content: `Error: ${msg}`, ephemeral: true });
    }
    return;
  }

  if (sub === 'accept-with') {
    if (!interaction.inGuild() || !interaction.guild) {
      await interaction.reply({ content: 'This command can only be used in a server.', ephemeral: true });
      return;
    }
    if (!(await requireCertifiedTrader(interaction))) return;

    await interaction.deferReply({ ephemeral: true });

    const tradeId = interaction.options.getInteger('trade_id', true);
    const providedOfferId = interaction.options.getInteger('offer_id', false);
    const giveCardNames = splitCardNames(interaction.options.getString('cards', true));
    const condition = interaction.options.getString('condition', true) as 'NM' | 'LP' | 'MP' | 'HP';
    const foil = interaction.options.getBoolean('foil') ?? false;
    const attachment = interaction.options.getAttachment('image', false) as Attachment | null;

    const db = await dbPromise;
    const trade = await db.get<TradeRow>('SELECT * FROM trades WHERE id = ? AND guild_id = ?', tradeId, interaction.guildId);
    if (!trade) {
      await interaction.editReply({ content: 'Trade not found.' });
      return;
    }
    if (trade.listing_type !== 'IN') {
      await interaction.editReply({ content: 'accept-with is only for Trade IN listings.' });
      return;
    }
    if (trade.creator_user_id !== interaction.user.id) {
      await interaction.editReply({ content: 'Only the trade creator can accept an offer.' });
      return;
    }
    if (trade.status !== 'OPEN') {
      await interaction.editReply({ content: `Trade is not open (status=${trade.status}).` });
      return;
    }
    if (!(await requireTicketChannel(interaction, trade))) return;

    let offer:
      | { id: number; offer_user_id: string; status: string }
      | null
      | undefined;

    if (providedOfferId != null) {
      offer = await db.get<{ id: number; offer_user_id: string; status: string }>(
        'SELECT id, offer_user_id, status FROM offers WHERE id = ? AND trade_id = ?',
        providedOfferId,
        tradeId
      );
    } else {
      const openOffers = (await db.all(
        "SELECT id, offer_user_id, status FROM offers WHERE trade_id = ? AND status = 'OPEN' ORDER BY id ASC",
        tradeId
      )) as Array<{ id: number; offer_user_id: string; status: string }>;

      if (openOffers.length === 0) {
        await interaction.editReply({ content: 'There are no OPEN offers to accept for this trade.' });
        return;
      }
      if (openOffers.length > 1) {
        await interaction.editReply({
          content:
            'Multiple OPEN offers exist. Re-run with an offer_id:\n' +
            openOffers.map((o) => `- offer_id:${o.id} from <@${o.offer_user_id}>`).join('\n')
        });
        return;
      }
      offer = openOffers[0];
    }

    if (!offer) {
      await interaction.editReply({ content: 'Offer not found for this trade.' });
      return;
    }
    if (offer.status !== 'OPEN') {
      await interaction.editReply({ content: `Offer is not open (status=${offer.status}).` });
      return;
    }

    // Pre-validate Scryfall lookups.
    const resolvedCards: Array<{ card: Awaited<ReturnType<typeof lookupCardByName>>; imageUrl?: string; price?: number }> = [];
    for (const name of giveCardNames) {
      const card = await lookupCardByName(name);
      const imageUrl = getBestImageUrl(card);
      const price = getRoughUsdPrice(card, foil);
      resolvedCards.push({ card, imageUrl, price });
    }

    try {
      await db.run('BEGIN IMMEDIATE');

      const freshTrade = await db.get<TradeRow>('SELECT * FROM trades WHERE id = ? AND guild_id = ?', tradeId, interaction.guildId);
      if (!freshTrade) throw new Error('Trade not found.');
      if (freshTrade.status !== 'OPEN') throw new Error(`Trade is not open (status=${freshTrade.status}).`);

      const freshOffer = await db.get<{ id: number; offer_user_id: string; status: string }>(
        'SELECT id, offer_user_id, status FROM offers WHERE id = ? AND trade_id = ?',
        offer.id,
        tradeId
      );
      if (!freshOffer) throw new Error('Offer not found for this trade.');
      if (freshOffer.status !== 'OPEN') throw new Error(`Offer is not open (status=${freshOffer.status}).`);

      // Add what the creator will give back onto the offer as "offer_gets".
      for (const { card, imageUrl, price } of resolvedCards) {
        await db.run(
          `INSERT INTO offer_items (offer_id, side, card_name, scryfall_id, image_url, price_cents, is_foil, condition)
           VALUES (?, 'offer_gets', ?, ?, ?, ?, ?, ?)`,
          offer.id,
          card.name,
          card.id,
          attachment?.url ?? imageUrl ?? null,
          usdToCents(price),
          foil ? 1 : 0,
          condition
        );
      }

      assertTransition(freshTrade.status, 'PENDING_PHOTOS');

      await db.run(`UPDATE offers SET status = 'ACCEPTED', updated_at = ? WHERE id = ?`, nowIso(), offer.id);
      await db.run(
        `UPDATE offers SET status = 'REJECTED', updated_at = ? WHERE trade_id = ? AND id != ?`,
        nowIso(),
        tradeId,
        offer.id
      );

      await db.run(
        `UPDATE trades
         SET accepted_offer_id = ?, fulfiller_user_id = ?, status = 'PENDING_PHOTOS', updated_at = ?
         WHERE id = ? AND guild_id = ?`,
        offer.id,
        offer.offer_user_id,
        nowIso(),
        tradeId,
        interaction.guildId
      );

      await db.run('COMMIT');
    } catch (e) {
      await db.run('ROLLBACK').catch(() => {});
      const msg = e instanceof Error ? e.message : 'Unknown error';
      await interaction.editReply({ content: `Error: ${msg}` });
      return;
    }

    if (interaction.channel && interaction.channel.type === ChannelType.GuildText) {
      const ticket = interaction.channel as TextChannel;
      if (attachment?.url) {
        const imgEmbed = new EmbedBuilder()
          .setTitle(`Creator trade-back photo for Trade #${tradeId}`)
          .setDescription(`Uploaded by <@${interaction.user.id}>`)
          .setImage(attachment.url)
          .setTimestamp(new Date());
        await ticket.send({ embeds: [imgEmbed] }).catch(() => {});
      }
      await ticket
        .send(
          `Offer accepted. Next: <@${offer.offer_user_id}> upload your photo with /trade photo trade_id:${tradeId} (attach image). ` +
            `Then <@${trade.creator_user_id}> verifies with /trade verify trade_id:${tradeId}.`
        )
        .catch(() => {});
    }

    if (interaction.guild) {
      await updateTradeListingMessage(db, interaction.guild, tradeId);
    }

    await interaction.editReply({ content: `Accepted offer #${offer.id} for Trade #${tradeId}.` });
    return;
  }

  if (sub === 'decline') {
    if (!interaction.inGuild() || !interaction.guild) {
      await interaction.reply({ content: 'This command can only be used in a server.', ephemeral: true });
      return;
    }
    if (!(await requireCertifiedTrader(interaction))) return;

    await interaction.deferReply({ ephemeral: true });

    const tradeId = interaction.options.getInteger('trade_id', true);
    const providedOfferId = interaction.options.getInteger('offer_id', false);
    const db = await dbPromise;
    const trade = await db.get<TradeRow>('SELECT * FROM trades WHERE id = ? AND guild_id = ?', tradeId, interaction.guildId);
    if (!trade) {
      await interaction.editReply({ content: 'Trade not found.' });
      return;
    }

    if (!(await requireTicketChannel(interaction, trade))) return;

    let offer:
      | { id: number; offer_user_id: string; status: string }
      | null
      | undefined;

    if (providedOfferId != null) {
      offer = await db.get<{ id: number; offer_user_id: string; status: string }>(
        'SELECT id, offer_user_id, status FROM offers WHERE id = ? AND trade_id = ?',
        providedOfferId,
        tradeId
      );
    } else {
      offer = await db.get<{ id: number; offer_user_id: string; status: string }>(
        "SELECT id, offer_user_id, status FROM offers WHERE trade_id = ? AND status = 'OPEN' ORDER BY id ASC LIMIT 1",
        tradeId
      );
    }

    if (!offer) {
      await interaction.editReply({ content: 'No OPEN offer found to decline.' });
      return;
    }
    if (offer.status !== 'OPEN') {
      await interaction.editReply({ content: `Offer is not open (status=${offer.status}).` });
      return;
    }

    const isCreator = interaction.user.id === trade.creator_user_id;
    const isOfferer = interaction.user.id === offer.offer_user_id;
    if (!isCreator && !isOfferer) {
      await interaction.editReply({ content: 'Only the trade creator or current offerer can decline this offer.' });
      return;
    }

    try {
      await db.run('BEGIN IMMEDIATE');
      await db.run(`UPDATE offers SET status = 'REJECTED', updated_at = ? WHERE id = ?`, nowIso(), offer.id);
      await db.run(
        `UPDATE trades SET ticket_channel_id = NULL, updated_at = ? WHERE id = ? AND guild_id = ? AND status = 'OPEN'`,
        nowIso(),
        tradeId,
        interaction.guildId
      );
      await db.run('COMMIT');
    } catch (e) {
      await db.run('ROLLBACK').catch(() => {});
      const msg = e instanceof Error ? e.message : 'Unknown error';
      await interaction.editReply({ content: `Error: ${msg}` });
      return;
    }

    // Delete the ticket channel after declining.
    try {
      if (interaction.channel && interaction.channel.type === ChannelType.GuildText) {
        const ch = interaction.channel as TextChannel;
        await ch.send(`Offer #${offer.id} declined. Re-opening trade for new offers...`).catch(() => {});
        await ch.delete('Trade offer declined; ticket no longer needed').catch(() => {});
      }
    } catch {
      // ignore
    }

    await interaction.editReply({ content: `Declined offer #${offer.id} and reopened Trade #${tradeId}.` });
    return;
  }

  if (sub === 'accept') {
    if (!interaction.inGuild()) {
      await interaction.reply({ content: 'This command can only be used in a server.', ephemeral: true });
      return;
    }

    if (!interaction.guild) {
      await interaction.reply({ content: 'Guild context missing.', ephemeral: true });
      return;
    }

    if (!(await requireCertifiedTrader(interaction))) return;

    await interaction.deferReply({ ephemeral: true });

    const tradeId = interaction.options.getInteger('trade_id', true);
    const providedOfferId = interaction.options.getInteger('offer_id', false);
    const db = await dbPromise;

    const trade = await db.get<TradeRow>('SELECT * FROM trades WHERE id = ? AND guild_id = ?', tradeId, interaction.guildId);
    if (!trade) {
      await interaction.editReply({ content: 'Trade not found.' });
      return;
    }

    if (!(await requireTicketChannel(interaction, trade))) return;

    if (trade.creator_user_id !== interaction.user.id) {
      await interaction.editReply({ content: 'Only the trade creator can accept an offer.' });
      return;
    }
    if (trade.status !== 'OPEN') {
      await interaction.editReply({ content: `Trade is not open (status=${trade.status}).` });
      return;
    }

    if (trade.listing_type === 'IN') {
      await interaction.editReply({
        content:
          'For Trade IN listings, use /trade accept-with in the ticket channel so you can specify what you will trade back.'
      });
      return;
    }

    let offer:
      | { id: number; offer_user_id: string; status: string }
      | null
      | undefined;

    if (providedOfferId != null) {
      offer = await db.get<{ id: number; offer_user_id: string; status: string }>(
        'SELECT id, offer_user_id, status FROM offers WHERE id = ? AND trade_id = ?',
        providedOfferId,
        tradeId
      );
    } else {
      const openOffers = (await db.all(
        "SELECT id, offer_user_id, status FROM offers WHERE trade_id = ? AND status = 'OPEN' ORDER BY id ASC",
        tradeId
      )) as Array<{ id: number; offer_user_id: string; status: string }>;

      if (openOffers.length === 0) {
        await interaction.editReply({ content: 'There are no OPEN offers to accept for this trade.' });
        return;
      }

      if (openOffers.length > 1) {
        await interaction.editReply({
          content:
            'Multiple OPEN offers exist. Re-run with an offer_id:\n' +
            openOffers.map((o) => `- offer_id:${o.id} from <@${o.offer_user_id}>`).join('\n')
        });
        return;
      }

      offer = openOffers[0];
    }

    if (!offer) {
      await interaction.editReply({ content: 'Offer not found for this trade.' });
      return;
    }
    if (offer.status !== 'OPEN') {
      await interaction.editReply({ content: `Offer is not open (status=${offer.status}).` });
      return;
    }

    // Ticket should already exist (created at offer time). If not, create it now.
    let ticketId = trade.ticket_channel_id ?? null;
    if (!ticketId) {
      ticketId = await createTradeTicketChannelNoDb(interaction.guild, tradeId, trade.creator_user_id, offer.offer_user_id);
      if (!ticketId) {
        await notifyAdminTicketFailure(interaction.guild, tradeId);
        await interaction.editReply({
          content:
            `Failed to create the ticket channel, so the trade was not updated. ` +
            `Please try again, or fix permissions/category and retry. (Trade #${tradeId})`
        });
        return;
      }
    }

    try {
      await db.run('BEGIN IMMEDIATE');

      const freshTrade = await db.get<TradeRow>('SELECT * FROM trades WHERE id = ? AND guild_id = ?', tradeId, interaction.guildId);
      if (!freshTrade) throw new Error('Trade not found.');
      if (freshTrade.status !== 'OPEN') throw new Error(`Trade is not open (status=${freshTrade.status}).`);

      const freshOffer = await db.get<{ id: number; offer_user_id: string; status: string }>(
        'SELECT id, offer_user_id, status FROM offers WHERE id = ? AND trade_id = ?',
        offer.id,
        tradeId
      );
      if (!freshOffer) throw new Error('Offer not found for this trade.');
      if (freshOffer.status !== 'OPEN') throw new Error(`Offer is not open (status=${freshOffer.status}).`);

      assertTransition(freshTrade.status, 'PENDING_PHOTOS');

      await db.run(`UPDATE offers SET status = 'ACCEPTED', updated_at = ? WHERE id = ?`, nowIso(), offer.id);
      await db.run(
        `UPDATE offers SET status = 'REJECTED', updated_at = ? WHERE trade_id = ? AND id != ?`,
        nowIso(),
        tradeId,
        offer.id
      );
      await db.run(
        `UPDATE trades
         SET accepted_offer_id = ?, fulfiller_user_id = ?, status = 'PENDING_PHOTOS', ticket_channel_id = ?, updated_at = ?
         WHERE id = ? AND guild_id = ?`,
        offer.id,
        offer.offer_user_id,
        ticketId,
        nowIso(),
        tradeId,
        interaction.guildId
      );

      await db.run('COMMIT');
    } catch (e) {
      await db.run('ROLLBACK').catch(() => {});
      try {
        const ch = await interaction.guild.channels.fetch(ticketId).catch(() => null);
        if (ch && ch.type === ChannelType.GuildText) await ch.delete('Rollback: accept failed after ticket creation').catch(() => {});
      } catch {
        // ignore
      }
      const msg = e instanceof Error ? e.message : 'Unknown error';
      await interaction.editReply({ content: `Error: ${msg}` });
      return;
    }

    const creator = await client.users.fetch(trade.creator_user_id);
    const fulfiller = await client.users.fetch(offer.offer_user_id);

    const dmText =
      `Trade #${tradeId} is now pending. The fulfiller should upload a photo of the card(s) they are offering in the ticket channel using ` +
      '`/trade photo trade_id:<id>` and attach an image. Then the creator verifies with `/trade verify trade_id:<id>`. (This command may not work in DMs.)';

    let dmWarn = '';
    const cOk = await creator.send(dmText).then(() => true).catch(() => false);
    const fOk = await fulfiller.send(dmText).then(() => true).catch(() => false);
    if (!cOk || !fOk) dmWarn = ' Warning: one or both parties have DMs disabled.';

    await creator.send(`Trade #${tradeId} ticket channel: <#${ticketId}> (continue the trade there).`).catch(() => {});
    await fulfiller.send(`Trade #${tradeId} ticket channel: <#${ticketId}> (continue the trade there).`).catch(() => {});

    await updateTradeListingMessage(db, interaction.guild, tradeId);

    await interaction.editReply({ content: `Accepted offer #${offer.id}. Both parties have been DM'd for photos.${dmWarn}` });
    return;
  }

  if (sub === 'photo') {
    if (!(await requireCertifiedTrader(interaction))) return;

    const tradeId = interaction.options.getInteger('trade_id', true);
    const attachment = interaction.options.getAttachment('image', true) as Attachment;
    const db = await dbPromise;
    const trade = await db.get<TradeRow>('SELECT * FROM trades WHERE id = ? AND guild_id = ?', tradeId, interaction.guildId);
    if (!trade) {
      await interaction.reply({ content: 'Trade not found.', ephemeral: true });
      return;
    }
    if (trade.status !== 'PENDING_PHOTOS') {
      await interaction.reply({ content: `Trade is not collecting fulfiller photos (status=${trade.status}).`, ephemeral: true });
      return;
    }

    // New rule: only the fulfiller uploads their offered card photo (in ticket).
    if (!trade.fulfiller_user_id) {
      await interaction.reply({ content: 'This trade does not have a fulfiller yet.', ephemeral: true });
      return;
    }
    if (interaction.user.id !== trade.fulfiller_user_id) {
      await interaction.reply({ content: 'Only the trade fulfiller can upload their offered card photo.', ephemeral: true });
      return;
    }

    if (!(await requireTicketChannel(interaction, trade))) return;
    if (!attachment.url) {
      await interaction.reply({ content: 'Attachment missing URL.', ephemeral: true });
      return;
    }

    // Store fulfiller photo URL on the trade, and also keep a row in trade_photos for audit.
    await db.run(
      `INSERT INTO trade_photos (trade_id, user_id, image_url, created_at) VALUES (?, ?, ?, ?)`,
      tradeId,
      interaction.user.id,
      attachment.url,
      nowIso()
    );

    await db.run(
      `UPDATE trades SET fulfiller_offer_image_url = ?, updated_at = ? WHERE id = ? AND guild_id = ?`,
      attachment.url,
      nowIso(),
      tradeId,
      interaction.guildId
    );

    await db.run(
      `INSERT OR IGNORE INTO trade_confirmations (trade_id, user_id, kind, created_at)
       VALUES (?, ?, 'sent_photo', ?)`,
      tradeId,
      interaction.user.id,
      nowIso()
    );

    if (interaction.guild) {
      await updateTradeListingMessage(db, interaction.guild, tradeId);
    }

    // Notify the creator in the ticket with a verify button.
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`creatorVerify:${tradeId}`)
        .setLabel('Verify fulfiller photo')
        .setStyle(ButtonStyle.Success)
    );

    try {
      const creator = await client.users.fetch(trade.creator_user_id);
      const ticketHint = trade.ticket_channel_id ? ` in <#${trade.ticket_channel_id}>` : '';
      if (interaction.channel && interaction.channel.type === ChannelType.GuildText) {
        await (interaction.channel as TextChannel).send({
          content:
            `<@${trade.creator_user_id}> the fulfiller uploaded a photo for Trade #${tradeId}. ` +
            `Review it on the trade listing message and verify${ticketHint} with /trade verify trade_id:${tradeId} or the button below.`,
          components: [row]
        });
      }
      await creator.send(`Trade #${tradeId}: fulfiller uploaded their offer photo. Verify it in the ticket channel.`).catch(() => {});
    } catch {
      // ignore
    }

    // Also post an embed into the ticket channel so the image is easy to view.
    if (interaction.channel && interaction.channel.type === ChannelType.GuildText) {
      const imgEmbed = new EmbedBuilder()
        .setTitle(`Fulfiller photo for Trade #${tradeId}`)
        .setDescription(`Uploaded by <@${interaction.user.id}>`)
        .setImage(attachment.url)
        .setTimestamp(new Date());
      await (interaction.channel as TextChannel).send({ embeds: [imgEmbed] }).catch(() => {});
    }

    await interaction.reply({
      content: `Photo uploaded for Trade #${tradeId}.`,
      ephemeral: true
    });
    return;
  }

  if (sub === 'verify') {
    if (!interaction.inGuild() || !interaction.guild) {
      await interaction.reply({ content: 'This command can only be used in a server.', ephemeral: true });
      return;
    }
    if (!(await requireCertifiedTrader(interaction))) return;

    await interaction.deferReply({ ephemeral: true });

    const tradeId = interaction.options.getInteger('trade_id', true);
    const db = await dbPromise;
    const trade = await db.get<TradeRow>('SELECT * FROM trades WHERE id = ? AND guild_id = ?', tradeId, interaction.guildId);
    if (!trade) {
      await interaction.editReply({ content: 'Trade not found.' });
      return;
    }

    if (!(await requireTicketChannel(interaction, trade))) return;

    if (trade.creator_user_id !== interaction.user.id) {
      await interaction.editReply({ content: 'Only the trade creator can verify the fulfiller photo.' });
      return;
    }
    if (!trade.fulfiller_user_id || !trade.fulfiller_offer_image_url) {
      await interaction.editReply({ content: 'No fulfiller photo has been uploaded yet.' });
      return;
    }
    if (trade.status !== 'PENDING_PHOTOS') {
      await interaction.editReply({ content: `Trade is not awaiting fulfiller verification (status=${trade.status}).` });
      return;
    }

    assertTransition(trade.status, 'VERIFIED');
    await db.run(
      `UPDATE trades SET status = 'VERIFIED', updated_at = ? WHERE id = ? AND guild_id = ?`,
      nowIso(),
      tradeId,
      interaction.guildId
    );

    await updateTradeListingMessage(db, interaction.guild, tradeId);

    await interaction.editReply({ content: `Verified fulfiller photo for Trade #${tradeId}. Next: coordinate meet-up and run /trade set-method trade_id:${tradeId} method:pickup.` });
    return;
  }

  if (sub === 'view') {
    const tradeId = interaction.options.getInteger('trade_id', true);
    const db = await dbPromise;
    const trade = await db.get<TradeRow>('SELECT * FROM trades WHERE id = ? AND guild_id = ?', tradeId, interaction.guildId);
    if (!trade) {
      await interaction.reply({ content: 'Trade not found.', ephemeral: true });
      return;
    }

    if (!(await requireTicketChannel(interaction, trade))) return;

    const items = (await db.all(
      'SELECT side, card_name, is_foil, condition FROM trade_items WHERE trade_id = ? ORDER BY id ASC',
      tradeId
    )) as Array<{ side: string; card_name: string; is_foil: number; condition: string }>;
    const offers = (await db.all(
      'SELECT id, offer_user_id, status, cash_cents FROM offers WHERE trade_id = ? ORDER BY id ASC',
      tradeId
    )) as Array<{ id: number; offer_user_id: string; status: string; cash_cents: number }>;

    const embed = new EmbedBuilder()
      .setTitle(`Trade #${tradeId}`)
      .addFields(
        { name: 'Status', value: trade.status, inline: true },
        { name: 'Type', value: trade.listing_type, inline: true }
      )
      .addFields({
        name: 'Cards',
        value:
          items
            .map((it: { card_name: string; is_foil: number; condition: string }) => `- ${it.card_name}${it.is_foil ? ' (Foil)' : ''} [${it.condition}]`)
            .join('\n') ||
          '(none)'
      })
      .addFields({
        name: 'Offers',
        value:
          offers
            .map((o: { id: number; offer_user_id: string; status: string; cash_cents: number }) => `#${o.id} from <@${o.offer_user_id}> (${o.status})${o.cash_cents ? ` +$${(o.cash_cents / 100).toFixed(2)}` : ''}`)
            .join('\n') ||
          '(none)'
      })
      .setTimestamp(new Date());

    await interaction.reply({ embeds: [embed], ephemeral: true });
    return;
  }

  if (sub === 'set-method') {
    if (!interaction.inGuild()) {
      await interaction.reply({ content: 'This command can only be used in a server.', ephemeral: true });
      return;
    }
    if (!(await requireCertifiedTrader(interaction))) return;

    await interaction.deferReply({ ephemeral: true });

    const tradeId = interaction.options.getInteger('trade_id', true);
    const method = interaction.options.getString('method', true) as 'shipping' | 'pickup';
    const db = await dbPromise;
    const trade = await db.get<TradeRow>('SELECT * FROM trades WHERE id = ? AND guild_id = ?', tradeId, interaction.guildId);
    if (!trade) {
      await interaction.editReply({ content: 'Trade not found.' });
      return;
    }

    const isCreator = interaction.user.id === trade.creator_user_id;
    const isFulfiller = interaction.user.id === trade.fulfiller_user_id;
    if (!isCreator && !isFulfiller) {
      await interaction.editReply({ content: 'Only the two trade participants can set the method.' });
      return;
    }

    if (trade.status !== 'VERIFIED' && trade.status !== 'SHIPPING') {
      await interaction.editReply({ content: `Trade is not ready to set method (status=${trade.status}).` });
      return;
    }

    if (isCreator) {
      await db.run(`UPDATE trades SET creator_method = ?, updated_at = ? WHERE id = ?`, method, nowIso(), tradeId);
    } else {
      await db.run(`UPDATE trades SET fulfiller_method = ?, updated_at = ? WHERE id = ?`, method, nowIso(), tradeId);
    }

    const updated = await db.get<TradeRow>('SELECT * FROM trades WHERE id = ? AND guild_id = ?', tradeId, interaction.guildId);
    const creatorReady = !!updated?.creator_method;
    const fulfillerReady = !!updated?.fulfiller_method;

    if (updated && updated.status === 'VERIFIED' && creatorReady && fulfillerReady) {
      assertTransition(updated.status, 'SHIPPING');
      await db.run(`UPDATE trades SET status = 'SHIPPING', updated_at = ? WHERE id = ?`, nowIso(), tradeId);
      try {
        const creator = await client.users.fetch(updated.creator_user_id);
        const fulfiller = updated.fulfiller_user_id ? await client.users.fetch(updated.fulfiller_user_id) : null;
        const msg =
          `Trade #${tradeId} is now active. Method: ${updated.creator_method === updated.fulfiller_method ? updated.creator_method : 'mixed'}. ` +
          `When you've completed the exchange, each of you run /trade done trade_id:${tradeId}.`;
        await creator.send(msg).catch(() => {});
        if (fulfiller) await fulfiller.send(msg).catch(() => {});
      } catch {
        // ignore
      }
    }

    await interaction.editReply({
      content:
        `Saved your method as ${method}. ` +
        `Waiting on: ` +
        `${creatorReady ? '' : 'creator '} ` +
        `${fulfillerReady ? '' : 'fulfiller'}`.trim()
    });
    return;
  }

  if (sub === 'done') {
    if (!interaction.inGuild()) {
      await interaction.reply({ content: 'This command can only be used in a server.', ephemeral: true });
      return;
    }
    if (!interaction.guild) {
      await interaction.reply({ content: 'Guild context missing.', ephemeral: true });
      return;
    }
    if (!(await requireCertifiedTrader(interaction))) return;

    await interaction.deferReply({ ephemeral: true });

    const tradeId = interaction.options.getInteger('trade_id', true);
    const db = await dbPromise;
    const trade = await db.get<TradeRow>('SELECT * FROM trades WHERE id = ? AND guild_id = ?', tradeId, interaction.guildId);
    if (!trade) {
      await interaction.editReply({ content: 'Trade not found.' });
      return;
    }

    if (!(await requireTicketChannel(interaction, trade))) return;

    const isParty = interaction.user.id === trade.creator_user_id || interaction.user.id === trade.fulfiller_user_id;
    if (!isParty) {
      await interaction.editReply({ content: 'Only the two trade participants can mark done.' });
      return;
    }

    if (trade.status !== 'SHIPPING') {
      await interaction.editReply({ content: `Trade is not in the shipping phase (status=${trade.status}).` });
      return;
    }

    await db.run(
      `INSERT OR IGNORE INTO trade_confirmations (trade_id, user_id, kind, created_at)
       VALUES (?, ?, 'received', ?)`,
      tradeId,
      interaction.user.id,
      nowIso()
    );

    const receivedRows = (await db.all(
      `SELECT DISTINCT user_id FROM trade_confirmations WHERE trade_id = ? AND kind = 'received'`,
      tradeId
    )) as Array<{ user_id: string }>;

    const creatorDone = receivedRows.some((r: { user_id: string }) => r.user_id === trade.creator_user_id);
    const fulfillerDone = !!trade.fulfiller_user_id && receivedRows.some((r: { user_id: string }) => r.user_id === trade.fulfiller_user_id);

    if (creatorDone && fulfillerDone) {
      assertTransition(trade.status, 'DONE');
      await db.run(`UPDATE trades SET status = 'DONE', updated_at = ? WHERE id = ?`, nowIso(), tradeId);

      try {
        await addRep({
          db,
          guild: interaction.guild,
          userId: trade.creator_user_id,
          delta: 1,
          reason: `Completed Trade #${tradeId}`
        });
        if (trade.fulfiller_user_id) {
          await addRep({
            db,
            guild: interaction.guild,
            userId: trade.fulfiller_user_id,
            delta: 1,
            reason: `Completed Trade #${tradeId}`
          });
        }
      } catch {
        // ignore
      }

      await updateTradeListingMessage(db, interaction.guild, tradeId);

      try {
        const receiptNumber = await postReceiptForTrade(db, interaction.guild, tradeId);
        // Delete ticket channel immediately after DONE.
        if (trade.ticket_channel_id) {
          try {
            const ch = await interaction.guild.channels.fetch(trade.ticket_channel_id).catch(() => null);
            if (ch && ch.type === ChannelType.GuildText) {
              await (ch as TextChannel).send('Trade completed. This ticket will now be deleted.').catch(() => {});
              await ch.delete('Trade completed').catch(() => {});
            }
          } catch {
            // ignore
          }
          await db.run(
            'UPDATE trades SET ticket_channel_id = NULL, updated_at = ? WHERE id = ? AND guild_id = ?',
            nowIso(),
            tradeId,
            interaction.guildId
          );
        }

        await interaction.editReply({
          content: `Trade #${tradeId} marked DONE by both parties. Receipt: #${receiptNumber} (posted in #${config.RECEIPTS_CHANNEL_NAME}).`
        });
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Unknown error';
        await interaction.editReply({ content: `Trade #${tradeId} marked DONE, but failed to post receipt: ${msg}` });
      }
      return;
    }

    const waitingOn = [
      creatorDone ? null : `<@${trade.creator_user_id}>`,
      trade.fulfiller_user_id && !fulfillerDone ? `<@${trade.fulfiller_user_id}>` : null
    ].filter(Boolean);

    await interaction.editReply({ content: `Recorded. Waiting on: ${waitingOn.join(', ')}` });
    return;
  }

  if (sub === 'cancel') {
    if (!interaction.inGuild() || !interaction.guild) {
      await interaction.reply({ content: 'This command can only be used in a server.', ephemeral: true });
      return;
    }
    if (!(await requireCertifiedTrader(interaction))) return;

    await interaction.deferReply({ ephemeral: true });

    const tradeId = interaction.options.getInteger('trade_id', true);
    const db = await dbPromise;
    const trade = await db.get<TradeRow>('SELECT * FROM trades WHERE id = ? AND guild_id = ?', tradeId, interaction.guildId);
    if (!trade) {
      await interaction.editReply({ content: 'Trade not found.' });
      return;
    }
    if (trade.creator_user_id !== interaction.user.id) {
      await interaction.editReply({ content: 'Only the trade creator can cancel the trade.' });
      return;
    }
    if (trade.status !== 'OPEN') {
      await interaction.editReply({ content: `Only OPEN trades can be canceled (status=${trade.status}).` });
      return;
    }

    await deleteTradeById(db, trade);
    await interaction.editReply({ content: `Trade #${tradeId} canceled and deleted.` });
    return;
  }

  if (sub === 'admin-cancel') {
    if (interaction.user.id !== config.ADMIN_USER_ID) {
      await interaction.reply({ content: 'Only the admin can cancel trades.', ephemeral: true });
      return;
    }
    if (!interaction.inGuild() || !interaction.guild) {
      await interaction.reply({ content: 'This command can only be used in a server.', ephemeral: true });
      return;
    }

    await interaction.deferReply({ ephemeral: true });

    const tradeId = interaction.options.getInteger('trade_id', true);
    const reason = interaction.options.getString('reason', false)?.trim() || '';
    const db = await dbPromise;

    const trade = await db.get<TradeRow>('SELECT * FROM trades WHERE id = ? AND guild_id = ?', tradeId, interaction.guildId);
    if (!trade) {
      await interaction.editReply({ content: 'Trade not found.' });
      return;
    }

    if (trade.status === 'DONE') {
      await interaction.editReply({ content: 'Trade is already DONE and cannot be admin-cancelled.' });
      return;
    }
    if (trade.status === 'CANCELLED') {
      await interaction.editReply({ content: 'Trade is already CANCELLED.' });
      return;
    }

    await db.run(
      `UPDATE offers SET status = 'REJECTED', updated_at = ? WHERE trade_id = ? AND status = 'OPEN'`,
      nowIso(),
      tradeId
    );
    await db.run(`UPDATE trades SET status = 'CANCELLED', updated_at = ? WHERE id = ?`, nowIso(), tradeId);

    await updateTradeListingMessage(db, interaction.guild, tradeId);

    const msgSuffix = reason ? ` Reason: ${reason}` : '';

    try {
      const creator = await client.users.fetch(trade.creator_user_id);
      await creator.send(`Trade #${tradeId} was cancelled by an admin.${msgSuffix}`).catch(() => {});
    } catch {
      // ignore
    }
    if (trade.fulfiller_user_id) {
      try {
        const fulfiller = await client.users.fetch(trade.fulfiller_user_id);
        await fulfiller.send(`Trade #${tradeId} was cancelled by an admin.${msgSuffix}`).catch(() => {});
      } catch {
        // ignore
      }
    }

    if (trade.ticket_channel_id) {
      try {
        const ch = await interaction.guild.channels.fetch(trade.ticket_channel_id).catch(() => null);
        if (ch && ch.type === ChannelType.GuildText) {
          await (ch as TextChannel)
            .send(`This trade has been cancelled by an admin.${msgSuffix} This channel will be deleted.`)
            .catch(() => {});
          await ch.delete('Admin cancelled trade').catch(() => {});
        }
      } catch {
        // ignore
      }

      await db.run(
        'UPDATE trades SET ticket_channel_id = NULL, updated_at = ? WHERE id = ? AND guild_id = ?',
        nowIso(),
        tradeId,
        interaction.guildId
      );
    }

    await interaction.editReply({ content: `Trade #${tradeId} cancelled.${msgSuffix}` });
    return;
  }

  if (sub === 'admin-all-trades') {
    if (interaction.user.id !== config.ADMIN_USER_ID) {
      await interaction.reply({ content: 'Only the admin can view all trades.', ephemeral: true });
      return;
    }
    if (!interaction.inGuild() || !interaction.guild) {
      await interaction.reply({ content: 'This command can only be used in a server.', ephemeral: true });
      return;
    }

    await interaction.deferReply({ ephemeral: true });

    const db = await dbPromise;
    const trades = (await db.all(
      `SELECT id, listing_type, status, creator_user_id, fulfiller_user_id, accepted_offer_id, ticket_channel_id, updated_at
       FROM trades
       WHERE guild_id = ?
         AND status NOT IN ('DONE', 'CANCELLED')
       ORDER BY id DESC
       LIMIT 50`,
      interaction.guildId
    )) as Array<{
      id: number;
      listing_type: 'OUT' | 'IN';
      status: string;
      creator_user_id: string;
      fulfiller_user_id: string | null;
      accepted_offer_id: number | null;
      ticket_channel_id: string | null;
      updated_at: string;
    }>;

    if (trades.length === 0) {
      await interaction.editReply({ content: 'No active trades.' });
      return;
    }

    const tradeIds = trades.map((t) => t.id);
    const offerCounts = (await db.all(
      `SELECT trade_id, SUM(CASE WHEN status = 'OPEN' THEN 1 ELSE 0 END) as open_count, COUNT(*) as total_count
       FROM offers
       WHERE trade_id IN (${tradeIds.map(() => '?').join(',')})
       GROUP BY trade_id`,
      ...tradeIds
    )) as Array<{ trade_id: number; open_count: number; total_count: number }>;

    const byTradeId = new Map<number, { open: number; total: number }>();
    for (const r of offerCounts) byTradeId.set(r.trade_id, { open: r.open_count ?? 0, total: r.total_count ?? 0 });

    const lines = trades.map((t) => {
      const counts = byTradeId.get(t.id) ?? { open: 0, total: 0 };
      const creator = `<@${t.creator_user_id}>`;
      const fulfiller = t.fulfiller_user_id ? `<@${t.fulfiller_user_id}>` : '(none)';
      const ticket = t.ticket_channel_id ? ` <#${t.ticket_channel_id}>` : '';
      const accepted = t.accepted_offer_id != null ? ` acceptedOffer=${t.accepted_offer_id}` : '';
      return `- #${t.id} (${t.listing_type}) status=${t.status}${accepted} offers=${counts.open}/${counts.total} ${creator} -> ${fulfiller}${ticket}`;
    });

    const header = `Active trades (max 50):`;
    const body = lines.join('\n');
    const content = `${header}\n${body}`;

    // Discord message limits; keep it simple.
    if (content.length <= 1900) {
      await interaction.editReply({ content });
      return;
    }

    await interaction.editReply({ content: `${header}\n(Too many to display in one message; narrow by querying the DB.)` });
    return;
  }

  if (sub === 'history') {
    if (!interaction.inGuild() || !interaction.guild) {
      await interaction.reply({ content: 'This command can only be used in a server.', ephemeral: true });
      return;
    }

    if (!isInTradersHistoryChannel(interaction)) {
      await interaction.reply({
        content: `Use this command in #${config.TRADERS_HISTORY_CHANNEL_NAME}.`,
        ephemeral: true
      });
      return;
    }

    const user = interaction.options.getUser('user', true);
    const db = await dbPromise;

    const trades = (await db.all(
      "SELECT id, creator_user_id, fulfiller_user_id, updated_at FROM trades WHERE status = 'DONE' AND (creator_user_id = ? OR fulfiller_user_id = ?) ORDER BY id DESC LIMIT 10",
      user.id,
      user.id
    )) as Array<{ id: number; creator_user_id: string; fulfiller_user_id: string | null; updated_at: string }>;

    const lines = trades.map((t) => {
      const other = t.creator_user_id === user.id ? t.fulfiller_user_id : t.creator_user_id;
      return `- Trade #${t.id} with ${other ? `<@${other}>` : '(unknown)'} (${t.updated_at})`;
    });

    const embed = new EmbedBuilder()
      .setTitle(`Trade History: ${user.tag}`)
      .setDescription(lines.join('\n') || '(no completed trades found)')
      .setTimestamp(new Date());

    await interaction.reply({ embeds: [embed] });
    return;
  }

  if (sub === 'delete') {
    if (interaction.user.id !== config.ADMIN_USER_ID) {
      await interaction.reply({ content: 'Only the admin can delete trades.', ephemeral: true });
      return;
    }
    if (!interaction.inGuild()) {
      await interaction.reply({ content: 'This command can only be used in a server.', ephemeral: true });
      return;
    }

    await interaction.deferReply({ ephemeral: true });

    const tradeId = interaction.options.getInteger('trade_id', true);
    const db = await dbPromise;
    const trade = await db.get<TradeRow>('SELECT * FROM trades WHERE id = ? AND guild_id = ?', tradeId, interaction.guildId);
    if (!trade) {
      await interaction.editReply({ content: 'Trade not found.' });
      return;
    }

    await deleteTradeById(db, trade);
    await interaction.editReply({ content: `Trade #${tradeId} deleted.` });
    return;
  }

  await interaction.reply({ content: 'Not implemented yet.', ephemeral: true });
}

async function handleVerify(interaction: ChatInputCommandInteraction) {
  const db = await dbPromise;
  await handleVerifyCommand({
    interaction,
    client,
    db,
    nowIso,
    adminUserId: config.ADMIN_USER_ID,
    requireTicketChannel,
    updateTradeListingMessage,
    assertTransition
  });
}

await client.login(config.DISCORD_TOKEN);
