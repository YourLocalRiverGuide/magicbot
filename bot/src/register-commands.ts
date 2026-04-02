import { REST, Routes, SlashCommandBuilder } from 'discord.js';
import { config } from './config.js';

const commands = [
  new SlashCommandBuilder()
    .setName('trade')
    .setDescription('Create and manage trades')
    .addSubcommand((sc) =>
      sc
        .setName('create')
        .setDescription('Create a trade listing')
        .addStringOption((o) =>
          o
            .setName('type')
            .setDescription('OUT = you are offering a card, IN = you are requesting a card')
            .setRequired(true)
            .addChoices({ name: 'OUT', value: 'OUT' }, { name: 'IN', value: 'IN' })
        )
        .addStringOption((o) => o.setName('cards').setDescription('Comma-separated card names').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('condition')
            .setDescription('Estimated condition')
            .setRequired(true)
            .addChoices(
              { name: 'Near Mint', value: 'NM' },
              { name: 'Light Play', value: 'LP' },
              { name: 'Medium Play', value: 'MP' },
              { name: 'Heavy Play', value: 'HP' }
            )
        )
        .addAttachmentOption((o) =>
          o
            .setName('image')
            .setDescription('Photo of your card(s). Required for OUT trades.')
            .setRequired(false)
        )
        .addBooleanOption((o) => o.setName('foil').setDescription('Foil? Applies to all cards in this command'))
    )
    .addSubcommand((sc) =>
      sc
        .setName('offer')
        .setDescription('Offer to fulfill a trade')
        .addIntegerOption((o) => o.setName('trade_id').setDescription('Trade ID').setRequired(true))
        .addStringOption((o) => o.setName('cards').setDescription('Comma-separated card names you offer').setRequired(true))
        .addAttachmentOption((o) =>
          o
            .setName('image')
            .setDescription('Optional photo of your offered card(s). If omitted, you can send it later in the ticket.')
            .setRequired(false)
        )
        .addBooleanOption((o) =>
          o
            .setName('photo_later')
            .setDescription('If true, you will send your photo later in the ticket channel')
            .setRequired(false)
        )
        .addStringOption((o) =>
          o
            .setName('condition')
            .setDescription('Estimated condition')
            .setRequired(true)
            .addChoices(
              { name: 'Near Mint', value: 'NM' },
              { name: 'Light Play', value: 'LP' },
              { name: 'Medium Play', value: 'MP' },
              { name: 'Heavy Play', value: 'HP' }
            )
        )
        .addBooleanOption((o) => o.setName('foil').setDescription('Foil? Applies to all cards in this command'))
        .addNumberOption((o) => o.setName('cash').setDescription('Optional cash add-on in USD (max 20)'))
    )
    .addSubcommand((sc) =>
      sc
        .setName('accept')
        .setDescription('Accept an offer on your trade')
        .addIntegerOption((o) => o.setName('trade_id').setDescription('Trade ID').setRequired(true))
        .addIntegerOption((o) => o.setName('offer_id').setDescription('Offer ID (optional if only one open offer)').setRequired(false))
    )
    .addSubcommand((sc) =>
      sc
        .setName('accept-with')
        .setDescription('Trade IN only: accept an offer and specify what you will trade back')
        .addIntegerOption((o) => o.setName('trade_id').setDescription('Trade ID').setRequired(true))
        .addIntegerOption((o) => o.setName('offer_id').setDescription('Offer ID (optional if only one open offer)').setRequired(false))
        .addStringOption((o) => o.setName('cards').setDescription('Comma-separated card names you will give').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('condition')
            .setDescription('Estimated condition')
            .setRequired(true)
            .addChoices(
              { name: 'Near Mint', value: 'NM' },
              { name: 'Light Play', value: 'LP' },
              { name: 'Medium Play', value: 'MP' },
              { name: 'Heavy Play', value: 'HP' }
            )
        )
        .addBooleanOption((o) => o.setName('foil').setDescription('Foil? Applies to all cards in this command'))
        .addAttachmentOption((o) =>
          o
            .setName('image')
            .setDescription('Optional photo of the card(s) you will trade back (sent into the ticket)')
            .setRequired(false)
        )
    )
    .addSubcommand((sc) =>
      sc
        .setName('decline')
        .setDescription('Decline an offer in a ticket channel and reopen the trade')
        .addIntegerOption((o) => o.setName('trade_id').setDescription('Trade ID').setRequired(true))
        .addIntegerOption((o) => o.setName('offer_id').setDescription('Offer ID (optional if only one open offer)').setRequired(false))
    )
    .addSubcommand((sc) =>
      sc
        .setName('set-method')
        .setDescription('Set your side of the trade method')
        .addIntegerOption((o) => o.setName('trade_id').setDescription('Trade ID').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('method')
            .setDescription('shipping or pickup')
            .setRequired(true)
            .addChoices({ name: 'Pick up / Meet up', value: 'pickup' }, { name: 'Shipping', value: 'shipping' })
        )
    )
    .addSubcommand((sc) =>
      sc
        .setName('done')
        .setDescription('Confirm you received the cards for this trade')
        .addIntegerOption((o) => o.setName('trade_id').setDescription('Trade ID').setRequired(true))
    )
    .addSubcommand((sc) =>
      sc
        .setName('verify')
        .setDescription('Trade creator: verify the fulfiller\'s offered card photo')
        .addIntegerOption((o) => o.setName('trade_id').setDescription('Trade ID').setRequired(true))
    )
    .addSubcommand((sc) =>
      sc
        .setName('photo')
        .setDescription('Upload a photo of your card(s) for a pending trade')
        .addIntegerOption((o) => o.setName('trade_id').setDescription('Trade ID').setRequired(true))
        .addAttachmentOption((o) => o.setName('image').setDescription('Card photo').setRequired(true))
    )
    .addSubcommand((sc) =>
      sc
        .setName('view')
        .setDescription('View a trade summary')
        .addIntegerOption((o) => o.setName('trade_id').setDescription('Trade ID').setRequired(true))
    )
    .addSubcommand((sc) =>
      sc
        .setName('my-open')
        .setDescription('List your active trades (use in #check-trades)')
    )
    .addSubcommand((sc) =>
      sc
        .setName('cancel')
        .setDescription('Cancel your OPEN trade')
        .addIntegerOption((o) => o.setName('trade_id').setDescription('Trade ID').setRequired(true))
    )
    .addSubcommand((sc) =>
      sc
        .setName('admin-cancel')
        .setDescription('Admin: cancel any trade at any stage')
        .addIntegerOption((o) => o.setName('trade_id').setDescription('Trade ID').setRequired(true))
        .addStringOption((o) => o.setName('reason').setDescription('Optional reason shown to users').setRequired(false))
    )
    .addSubcommand((sc) =>
      sc
        .setName('admin-all-trades')
        .setDescription('Admin: list all active trades across all stages')
    )
    .addSubcommand((sc) =>
      sc
        .setName('history')
        .setDescription('View a trader\'s completed trade history (use in #traders-history)')
        .addUserOption((o) => o.setName('user').setDescription('User to look up').setRequired(true))
    )
    .addSubcommand((sc) =>
      sc
        .setName('delete')
        .setDescription('Admin: delete a trade (does not reset trade numbers)')
        .addIntegerOption((o) => o.setName('trade_id').setDescription('Trade ID').setRequired(true))
    ),

  new SlashCommandBuilder()
    .setName('verify')
    .setDescription('Admin: verify photos and move trade forward')
    .addIntegerOption((o) => o.setName('trade_id').setDescription('Trade ID').setRequired(true))

  ,
  new SlashCommandBuilder()
    .setName('rep')
    .setDescription('Show a user\'s trader reputation')
    .addUserOption((o) => o.setName('user').setDescription('User to look up').setRequired(false))
].map((c) => c.toJSON());

async function main() {
  const rest = new REST({ version: '10' }).setToken(config.DISCORD_TOKEN);
  await rest.put(Routes.applicationGuildCommands(config.DISCORD_APP_ID, config.GUILD_ID), { body: commands });
  console.log('Registered commands');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
