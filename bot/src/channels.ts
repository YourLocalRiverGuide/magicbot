import {
  ChannelType,
  type ChatInputCommandInteraction,
  type Guild,
  type GuildMember,
  type TextChannel
} from 'discord.js';
import { config } from './config.js';

export async function resolveGuildTextChannelByNameFromGuild(guild: Guild, name: string): Promise<TextChannel | null> {
  const channels = await guild.channels.fetch();
  const match = channels.find(
    (c): c is TextChannel => !!c && c.type === ChannelType.GuildText && c.name.toLowerCase() === name.toLowerCase()
  );
  return match ?? null;
}

export async function resolveGuildTextChannelByName(
  interaction: ChatInputCommandInteraction,
  name: string
): Promise<TextChannel | null> {
  if (!interaction.guild) return null;
  return resolveGuildTextChannelByNameFromGuild(interaction.guild, name);
}

export async function resolveTradersHistoryChannel(guild: Guild): Promise<TextChannel | null> {
  if (config.TRADERS_HISTORY_CHANNEL_ID) {
    try {
      const ch = await guild.channels.fetch(config.TRADERS_HISTORY_CHANNEL_ID);
      if (ch && ch.type === ChannelType.GuildText) return ch as TextChannel;
    } catch {
      // ignore
    }
  }
  return resolveGuildTextChannelByNameFromGuild(guild, config.TRADERS_HISTORY_CHANNEL_NAME);
}

export async function resolveAdminTradeVerifyChannel(guild: Guild): Promise<TextChannel | null> {
  if (config.ADMIN_TRADE_VERIFY_CHANNEL_ID) {
    try {
      const ch = await guild.channels.fetch(config.ADMIN_TRADE_VERIFY_CHANNEL_ID);
      if (ch && ch.type === ChannelType.GuildText) return ch as TextChannel;
    } catch {
      // ignore
    }
  }
  return resolveGuildTextChannelByNameFromGuild(guild, config.ADMIN_TRADE_VERIFY_CHANNEL_NAME);
}

export async function resolveReceiptsChannel(guild: Guild): Promise<TextChannel | null> {
  if (config.RECEIPTS_CHANNEL_ID) {
    try {
      const ch = await guild.channels.fetch(config.RECEIPTS_CHANNEL_ID);
      if (ch && ch.type === ChannelType.GuildText) return ch as TextChannel;
    } catch {
      // ignore
    }
  }
  return resolveGuildTextChannelByNameFromGuild(guild, config.RECEIPTS_CHANNEL_NAME);
}

export function isInNamedChannel(interaction: ChatInputCommandInteraction, channelName: string): boolean {
  const ch = interaction.channel;
  if (!ch || ch.type !== ChannelType.GuildText) return false;
  return (ch as TextChannel).name.toLowerCase() === channelName.toLowerCase();
}

export function isInTradersHistoryChannel(interaction: ChatInputCommandInteraction): boolean {
  const ch = interaction.channel;
  if (!ch || ch.type !== ChannelType.GuildText) return false;
  if (config.TRADERS_HISTORY_CHANNEL_ID) return ch.id === config.TRADERS_HISTORY_CHANNEL_ID;
  return (ch as TextChannel).name.toLowerCase() === config.TRADERS_HISTORY_CHANNEL_NAME.toLowerCase();
}

export function isInCheckTradesChannel(interaction: ChatInputCommandInteraction): boolean {
  const ch = interaction.channel;
  if (!ch || ch.type !== ChannelType.GuildText) return false;
  if (config.CHECK_TRADES_CHANNEL_ID) return ch.id === config.CHECK_TRADES_CHANNEL_ID;
  return (ch as TextChannel).name.toLowerCase() === config.CHECK_TRADES_CHANNEL_NAME.toLowerCase();
}

export async function requireCertifiedTrader(interaction: ChatInputCommandInteraction): Promise<boolean> {
  const member = interaction.member as GuildMember | null;
  if (!member) return false;
  const hasRole = config.CERTIFIED_TRADERS_ROLE_ID
    ? member.roles.cache.has(config.CERTIFIED_TRADERS_ROLE_ID)
    : member.roles.cache.some((r) => r.name === config.CERTIFIED_TRADERS_ROLE_NAME);
  if (!hasRole) {
    await interaction.reply({
      content: `You must have the @${config.CERTIFIED_TRADERS_ROLE_NAME} role to use trading commands.`,
      ephemeral: true
    });
    return false;
  }
  return true;
}

export async function requireCertifiedTraderByUserId(guild: Guild, userId: string): Promise<boolean> {
  try {
    const member = await guild.members.fetch(userId);
    return config.CERTIFIED_TRADERS_ROLE_ID
      ? member.roles.cache.has(config.CERTIFIED_TRADERS_ROLE_ID)
      : member.roles.cache.some((r) => r.name === config.CERTIFIED_TRADERS_ROLE_NAME);
  } catch {
    return false;
  }
}

export async function safeEphemeralReply(
  interaction: {
    deferred?: boolean;
    replied?: boolean;
    reply: (opts: { content: string; ephemeral: boolean }) => Promise<unknown>;
    editReply: (opts: { content: string }) => Promise<unknown>;
    followUp: (opts: { content: string; ephemeral: boolean }) => Promise<unknown>;
  },
  content: string
): Promise<void> {
  try {
    if (interaction.deferred) {
      await interaction.editReply({ content });
      return;
    }
    if (interaction.replied) {
      await interaction.followUp({ content, ephemeral: true });
      return;
    }
    await interaction.reply({ content, ephemeral: true });
  } catch {
    // ignore
  }
}
