import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { z } from 'zod';

const here = dirname(fileURLToPath(import.meta.url));
// When compiled, this file lives in dist/. We want bot/.env.
const envPath = resolve(here, '../.env');
dotenv.config({ path: envPath });

const ConfigSchema = z.object({
  DISCORD_TOKEN: z.string().min(1),
  DISCORD_APP_ID: z.string().min(1),
  GUILD_ID: z.string().min(1),
  ADMIN_USER_ID: z.string().min(1),
  CERTIFIED_TRADERS_ROLE_NAME: z.string().min(1).default('Certified Traders'),
  CERTIFIED_TRADERS_ROLE_ID: z
    .string()
    .transform((v) => (v.trim().length ? v : undefined))
    .optional(),
  TRADING_OUT_CHANNEL_NAME: z.string().min(1).default('trading-out'),
  TRADING_IN_CHANNEL_NAME: z.string().min(1).default('trading-in'),
  WELCOME_CHANNEL_NAME: z.string().min(1).default('welcome'),
  RULES_CHANNEL_NAME: z.string().min(1).default('rules'),
  ADMIN_TRADE_VERIFY_CHANNEL_NAME: z.string().min(1).default('admin-trade-verify'),
  ADMIN_TRADE_VERIFY_CHANNEL_ID: z
    .string()
    .transform((v) => (v.trim().length ? v : undefined))
    .optional(),
  CHECK_TRADES_CHANNEL_NAME: z.string().min(1).default('check-trades'),
  CHECK_TRADES_CHANNEL_ID: z
    .string()
    .transform((v) => (v.trim().length ? v : undefined))
    .optional(),
  RECEIPTS_CHANNEL_NAME: z.string().min(1).default('receipts'),
  RECEIPTS_CHANNEL_ID: z
    .string()
    .transform((v) => (v.trim().length ? v : undefined))
    .optional(),
  TRADERS_HISTORY_CHANNEL_NAME: z.string().min(1).default('trade-history'),
  TRADERS_HISTORY_CHANNEL_ID: z
    .string()
    .transform((v) => (v.trim().length ? v : undefined))
    .optional(),
  TICKETS_CATEGORY_NAME: z.string().min(1).default('tickets'),
  TICKETS_CATEGORY_ID: z
    .string()
    .transform((v) => (v.trim().length ? v : undefined))
    .optional(),
  TRADE_LOG_CHANNEL_ID: z
    .string()
    .transform((v) => (v.trim().length ? v : undefined))
    .optional(),
  DB_PATH: z.string().min(1).default('./data/trades.sqlite'),
  PHOTO_MODE: z.enum(['dm_admin']).default('dm_admin')
});

export type BotConfig = z.infer<typeof ConfigSchema>;

export const config: BotConfig = ConfigSchema.parse({
  DISCORD_TOKEN: process.env.DISCORD_TOKEN,
  DISCORD_APP_ID: process.env.DISCORD_APP_ID,
  GUILD_ID: process.env.GUILD_ID,
  ADMIN_USER_ID: process.env.ADMIN_USER_ID,
  CERTIFIED_TRADERS_ROLE_NAME: process.env.CERTIFIED_TRADERS_ROLE_NAME,
  CERTIFIED_TRADERS_ROLE_ID: process.env.CERTIFIED_TRADERS_ROLE_ID,
  TRADING_OUT_CHANNEL_NAME: process.env.TRADING_OUT_CHANNEL_NAME,
  TRADING_IN_CHANNEL_NAME: process.env.TRADING_IN_CHANNEL_NAME,
  WELCOME_CHANNEL_NAME: process.env.WELCOME_CHANNEL_NAME,
  RULES_CHANNEL_NAME: process.env.RULES_CHANNEL_NAME,
  ADMIN_TRADE_VERIFY_CHANNEL_NAME: process.env.ADMIN_TRADE_VERIFY_CHANNEL_NAME,
  ADMIN_TRADE_VERIFY_CHANNEL_ID: process.env.ADMIN_TRADE_VERIFY_CHANNEL_ID,
  CHECK_TRADES_CHANNEL_NAME: process.env.CHECK_TRADES_CHANNEL_NAME,
  CHECK_TRADES_CHANNEL_ID: process.env.CHECK_TRADES_CHANNEL_ID,
  RECEIPTS_CHANNEL_NAME: process.env.RECEIPTS_CHANNEL_NAME,
  RECEIPTS_CHANNEL_ID: process.env.RECEIPTS_CHANNEL_ID,
  TRADERS_HISTORY_CHANNEL_NAME: process.env.TRADERS_HISTORY_CHANNEL_NAME,
  TRADERS_HISTORY_CHANNEL_ID: process.env.TRADERS_HISTORY_CHANNEL_ID,
  TICKETS_CATEGORY_NAME: process.env.TICKETS_CATEGORY_NAME,
  TICKETS_CATEGORY_ID: process.env.TICKETS_CATEGORY_ID,
  TRADE_LOG_CHANNEL_ID: process.env.TRADE_LOG_CHANNEL_ID,
  DB_PATH: process.env.DB_PATH,
  PHOTO_MODE: process.env.PHOTO_MODE
});
