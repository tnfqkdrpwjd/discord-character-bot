import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  AutocompleteInteraction,
  TextChannel,
  MessageFlags,
} from 'discord.js';

import { findByName, getGuildConfig } from '../store/cache.js';
import { getCurrentAvatarUrl } from '../store/channelStore.js';
import { resolvePlaceholders } from '../store/placeholders.js';
import { getChannelWebhook } from '../webhook/webhookManager.js';
import { respondWithCharacterNames } from './autocomplete.js';
import { processDiceCommand } from '../services/diceService.js';

export const sayCommand = new SlashCommandBuilder()
  .setName('대사')
  .setDescription('캐릭터로 대사를 보냅니다')
  .addStringOption((opt) =>
    opt
      .setName('캐릭터')
      .setDescription('말할 캐릭터')
      .setRequired(true)
      .setAutocomplete(true),
  )
  .addStringOption((opt) =>
    opt.setName('내용').setDescription('대사 내용').setRequired(true),
  );

export async function handleSayAutocomplete(
  interaction: AutocompleteInteraction,
) {
  const focused = interaction.options.getFocused(true);

  if (focused.name === '캐릭터') {
    await respondWithCharacterNames(interaction, focused.value);
  }
}

export async function handleSayCommand(
  interaction: ChatInputCommandInteraction,
) {
  if (!interaction.guild || !interaction.channel) {
    await interaction.reply({
      content: '이 명령어는 서버 안에서만 사용할 수 있습니다.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const name = interaction.options.getString('캐릭터', true);

  const record = findByName(interaction.guild.id, name);

  if (!record) {
    await interaction.reply({
      content: `'${name}'을(를) 찾을 수 없습니다.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (!record.data.permittedUserIds.includes(interaction.user.id)) {
    await interaction.reply({
      content: '이 캐릭터를 다룰 권한이 없습니다.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // 다이스 API 호출 등 3초를 넘길 수 있는 작업이 있으므로 defer
  await interaction.deferReply({
    flags: MessageFlags.Ephemeral,
  });

  try {
    // ----------------------------------------
    // 1. 플레이스홀더 처리
    // ----------------------------------------

    const resolvedContent = resolvePlaceholders(
      record,
      interaction.options.getString('내용', true),
    );

    // ----------------------------------------
    // 2. BCDice 처리
    // ----------------------------------------

    const guildConfig = getGuildConfig(interaction.guild.id);

    let content = resolvedContent;

    if (guildConfig) {
      content = await processDiceCommand(resolvedContent, guildConfig.data);
    }

    // ----------------------------------------
    // 3. 웹훅 전송
    // ----------------------------------------

    const channel = interaction.channel as TextChannel;

    const avatarURL = await getCurrentAvatarUrl(interaction.guild, record);

    const webhook = await getChannelWebhook(
      channel,
      interaction.client.user!.id,
    );

    await webhook.send({
      content,
      username: record.data.name,
      avatarURL,
    });

    // ----------------------------------------
    // 4. 성공 메시지는 표시하지 않고 interaction만 종료
    // ----------------------------------------

    await interaction.deleteReply();
  } catch (err) {
    console.error(`[대사] 처리 실패 (캐릭터: ${name}):`, err);

    // 실패했을 때만 사용자에게 오류 표시
    await interaction.editReply({
      content: `처리 중 오류가 발생했습니다.\n${
        err instanceof Error ? err.message : String(err)
      }`,
    });
  }
}
