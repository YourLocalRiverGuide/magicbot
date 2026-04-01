import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Client,
  type Guild,
  type TextChannel
} from 'discord.js';

export type TradeRow = {
  id: number;
  guild_id: string;
  creator_user_id: string;
  fulfiller_user_id: string | null;
  listing_type: 'OUT' | 'IN';
  status: string;
  listing_channel_id: string | null;
  listing_message_id: string | null;
  ticket_channel_id?: string | null;
  accepted_offer_id: number | null;
  creator_method?: 'shipping' | 'pickup' | null;
  fulfiller_method?: 'shipping' | 'pickup' | null;
};

export type DbLike = {
  get: <T>(sql: string, ...params: any[]) => Promise<T | undefined>;
  all: <T>(sql: string, ...params: any[]) => Promise<T[]>;
  run: (sql: string, ...params: any[]) => Promise<any>;
};

export async function handleVerifyPhotoButton<TDb extends DbLike>(args: {
  interaction: ButtonInteraction;
  client: Client;
  db: TDb;
  guild: Guild;
  adminUserId: string;
  nowIso: () => string;
  updateTradeListingMessage: (db: TDb, guild: Guild, tradeId: number) => Promise<void>;
  assertTransition: (from: string, to: string) => void;
}): Promise<void> {
  const { interaction, client, db, guild, adminUserId, nowIso, updateTradeListingMessage, assertTransition } = args;

  if (interaction.user.id !== adminUserId) {
    await interaction.reply({ content: 'Only the admin can verify photos.', ephemeral: true });
    return;
  }

  const photoId = Number(interaction.customId.split(':')[1]);
  if (!Number.isFinite(photoId)) {
    await interaction.reply({ content: 'Invalid photo id.', ephemeral: true });
    return;
  }

  await interaction.deferReply({ ephemeral: true });

  const photo = await db.get<{
    id: number;
    trade_id: number;
    user_id: string;
    image_url: string;
    is_verified: number;
    admin_verify_channel_id: string | null;
    admin_verify_message_id: string | null;
  }>('SELECT * FROM trade_photos WHERE id = ?', photoId);

  if (!photo) {
    await interaction.editReply({ content: 'Photo not found.' });
    return;
  }

  if (photo.is_verified) {
    await interaction.editReply({ content: 'Photo already verified.' });
    return;
  }

  if (
    photo.admin_verify_channel_id &&
    photo.admin_verify_message_id &&
    (interaction.channelId !== photo.admin_verify_channel_id || interaction.message.id !== photo.admin_verify_message_id)
  ) {
    await interaction.editReply({ content: 'This verify button is no longer valid. Use the most recent admin verify post.' });
    return;
  }

  const trade = await db.get<TradeRow>('SELECT * FROM trades WHERE id = ?', photo.trade_id);
  if (!trade) {
    await interaction.editReply({ content: 'Trade not found for this photo.' });
    return;
  }

  if (trade.status === 'DONE' || trade.status === 'CANCELLED') {
    await interaction.editReply({ content: `Trade is ${trade.status}; photo verification is disabled.` });
    return;
  }

  await db.run(`UPDATE trade_photos SET is_verified = 1, verified_at = ? WHERE id = ?`, nowIso(), photoId);

  if (photo.admin_verify_channel_id && photo.admin_verify_message_id) {
    try {
      const ch = await guild.channels.fetch(photo.admin_verify_channel_id);
      if (ch && ch.type === ChannelType.GuildText) {
        const msg = await (ch as TextChannel).messages.fetch(photo.admin_verify_message_id);
        const embed = msg.embeds[0] ? EmbedBuilder.from(msg.embeds[0]) : new EmbedBuilder();
        embed.setFooter({ text: 'VERIFIED' });
        const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setCustomId(`verifyPhoto:${photoId}`).setLabel('Verified').setStyle(ButtonStyle.Success).setDisabled(true)
        );
        await msg.edit({ embeds: [embed], components: [row] }).catch(() => {});
      }
    } catch {
      // ignore
    }
  }

  if (trade.fulfiller_user_id) {
    const verifiedUsers = (await db.all(
      'SELECT DISTINCT user_id FROM trade_photos WHERE trade_id = ? AND is_verified = 1',
      photo.trade_id
    )) as Array<{ user_id: string }>;

    const hasCreator = verifiedUsers.some((r) => r.user_id === trade.creator_user_id);
    const hasFulfiller = verifiedUsers.some((r) => r.user_id === trade.fulfiller_user_id);

    if (hasCreator && hasFulfiller && trade.status === 'PENDING_VERIFY') {
      assertTransition(trade.status, 'VERIFIED');
      await db.run(`UPDATE trades SET status = 'VERIFIED', updated_at = ? WHERE id = ?`, nowIso(), trade.id);
      await updateTradeListingMessage(db, guild, trade.id);
      if (trade.ticket_channel_id) {
        const tCh = await guild.channels.fetch(trade.ticket_channel_id).catch(() => null);
        if (tCh && tCh.type === ChannelType.GuildText) {
          await (tCh as TextChannel)
            .send(
              `Trade #${trade.id}: photos verified. Next step: coordinate meetup and run /trade set-method trade_id:${trade.id} method:pickup.`
            )
            .catch(() => {});
        }
      }
    }
  }

  await interaction.editReply({ content: `Verified photo #${photoId}.` });
}

export async function handleVerifyCommand<TDb extends DbLike>(args: {
  interaction: ChatInputCommandInteraction;
  client: Client;
  db: TDb;
  nowIso: () => string;
  adminUserId: string;
  requireTicketChannel: (interaction: ChatInputCommandInteraction, trade: TradeRow) => Promise<boolean>;
  updateTradeListingMessage: (db: TDb, guild: Guild, tradeId: number) => Promise<void>;
  assertTransition: (from: string, to: string) => void;
}): Promise<void> {
  const { interaction, client, db, nowIso, adminUserId, requireTicketChannel, updateTradeListingMessage, assertTransition } = args;

  if (interaction.user.id !== adminUserId) {
    await interaction.reply({ content: 'Only the admin can verify trades.', ephemeral: true });
    return;
  }

  if (!interaction.inGuild() || !interaction.guild) {
    await interaction.reply({ content: 'This command can only be used in a server.', ephemeral: true });
    return;
  }

  await interaction.deferReply({ ephemeral: true });

  const tradeId = interaction.options.getInteger('trade_id', true);
  const trade = await db.get<TradeRow>('SELECT * FROM trades WHERE id = ? AND guild_id = ?', tradeId, interaction.guildId);
  if (!trade) {
    await interaction.editReply({ content: 'Trade not found.' });
    return;
  }

  if (!(await requireTicketChannel(interaction, trade))) return;

  if (trade.status === 'PENDING_PHOTOS') {
    const countRows = (await db.all(
      `SELECT DISTINCT user_id FROM trade_confirmations WHERE trade_id = ? AND kind = 'sent_photo'`,
      tradeId
    )) as Array<{ user_id: string }>;

    const hasCreator = countRows.some((r) => r.user_id === trade.creator_user_id);
    const hasFulfiller = !!trade.fulfiller_user_id && countRows.some((r) => r.user_id === trade.fulfiller_user_id);

    if (!hasCreator || !hasFulfiller) {
      const missing: string[] = [];
      if (!hasCreator) missing.push(`<@${trade.creator_user_id}>`);
      if (trade.fulfiller_user_id && !hasFulfiller) missing.push(`<@${trade.fulfiller_user_id}>`);
      await interaction.editReply({
        content:
          `Trade is still waiting on photos from: ${missing.join(', ')}. ` +
          `Ask them to run /trade photo trade_id:${tradeId} in the server.`
      });
      return;
    }

    assertTransition(trade.status, 'PENDING_VERIFY');
    await db.run(`UPDATE trades SET status = 'PENDING_VERIFY', updated_at = ? WHERE id = ?`, nowIso(), tradeId);
    trade.status = 'PENDING_VERIFY';
  }

  if (trade.status !== 'PENDING_VERIFY') {
    await interaction.editReply({ content: `Trade is not ready to verify (status=${trade.status}).` });
    return;
  }

  assertTransition(trade.status, 'VERIFIED');
  await db.run(`UPDATE trades SET status = 'VERIFIED', updated_at = ? WHERE id = ?`, nowIso(), tradeId);

  await updateTradeListingMessage(db, interaction.guild, tradeId);

  const creator = await client.users.fetch(trade.creator_user_id);
  const fulfiller = trade.fulfiller_user_id ? await client.users.fetch(trade.fulfiller_user_id) : null;
  const msg =
    `Trade #${tradeId} has been verified. Shipping is currently disabled, so please coordinate a meet-up via DMs. ` +
    `Each of you should run /trade set-method trade_id:${tradeId} method:pickup. Once both have done that, the trade will move forward.`;
  await creator.send(msg).catch(() => {});
  if (fulfiller) await fulfiller.send(msg).catch(() => {});

  await interaction.editReply({ content: `Trade #${tradeId} verified.` });
}
