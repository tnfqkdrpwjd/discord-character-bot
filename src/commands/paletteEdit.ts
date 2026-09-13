import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  AutocompleteInteraction,
  MessageFlags,
} from 'discord.js';
import { findByName } from '../store/cache.js';
import { saveCharacter } from '../store/channelStore.js';
import { respondWithCharacterNames } from './autocomplete.js';

export const paletteAddCommand = new SlashCommandBuilder()
  .setName('팔레트추가')
  .setDescription('캐릭터의 채팅 팔레트에 새 항목을 추가합니다')
  .addStringOption((opt) =>
    opt
      .setName('캐릭터')
      .setDescription('캐릭터')
      .setRequired(true)
      .setAutocomplete(true),
  )
  .addStringOption((opt) =>
    opt
      .setName('명령어')
      .setDescription('추가할 팔레트 문구')
      .setRequired(true),
  );

export const paletteRemoveCommand = new SlashCommandBuilder()
  .setName('팔레트삭제')
  .setDescription('캐릭터의 채팅 팔레트에서 항목을 삭제합니다')
  .addStringOption((opt) =>
    opt
      .setName('캐릭터')
      .setDescription('캐릭터')
      .setRequired(true)
      .setAutocomplete(true),
  )
  .addStringOption((opt) =>
    opt
      .setName('명령어')
      .setDescription('삭제할 팔레트 항목 (검색됨)')
      .setRequired(true)
      .setAutocomplete(true),
  );

export async function handlePaletteAddAutocomplete(
  interaction: AutocompleteInteraction,
) {
  const focused = interaction.options.getFocused(true);
  if (focused.name === '캐릭터') {
    await respondWithCharacterNames(interaction, focused.value);
  }
}

export async function handlePaletteRemoveAutocomplete(
  interaction: AutocompleteInteraction,
) {
  const focused = interaction.options.getFocused(true);

  if (focused.name === '캐릭터') {
    await respondWithCharacterNames(interaction, focused.value);
    return;
  }

  if (focused.name === '명령어') {
    if (!interaction.guild) {
      await interaction.respond([]);
      return;
    }
    const charName = interaction.options.getString('캐릭터');
    const record = charName
      ? findByName(interaction.guild.id, charName)
      : undefined;
    if (!record) {
      await interaction.respond([]);
      return;
    }

    const q = focused.value.toLowerCase();
    const matches = record.data.commands
      .map((c, i) => ({ c, i }))
      .filter(({ c }) => c.toLowerCase().includes(q))
      .slice(0, 25);

    await interaction.respond(
      matches.map(({ c, i }) => ({
        name: c.length > 100 ? c.slice(0, 97) + '...' : c,
        value: String(i), // 텍스트가 길 수 있어 인덱스로 전달
      })),
    );
  }
}

export async function handlePaletteAddCommand(
  interaction: ChatInputCommandInteraction,
) {
  if (!interaction.guild) {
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

  const newLine = interaction.options.getString('명령어', true).trim();
  if (!newLine) {
    await interaction.reply({
      content: '빈 문자열은 추가할 수 없습니다.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  record.data.commands.push(newLine);
  await saveCharacter(interaction.guild, record.data);

  await interaction.reply({
    content: `**${name}**의 팔레트에 추가했습니다: ${newLine}\n(총 ${record.data.commands.length}개)`,
    flags: MessageFlags.Ephemeral,
  });
}

export async function handlePaletteRemoveCommand(
  interaction: ChatInputCommandInteraction,
) {
  if (!interaction.guild) {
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

  const raw = interaction.options.getString('명령어', true);
  const index = Number(raw);

  let removed: string | undefined;
  if (Number.isInteger(index) && record.data.commands[index] !== undefined) {
    removed = record.data.commands[index];
    record.data.commands.splice(index, 1);
  } else {
    // 자동완성 없이 직접 텍스트를 정확히 입력한 경우 대비
    const foundIndex = record.data.commands.indexOf(raw);
    if (foundIndex !== -1) {
      removed = record.data.commands[foundIndex];
      record.data.commands.splice(foundIndex, 1);
    }
  }

  if (removed === undefined) {
    await interaction.reply({
      content: '해당 팔레트 항목을 찾을 수 없습니다.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await saveCharacter(interaction.guild, record.data);

  await interaction.reply({
    content: `**${name}**의 팔레트에서 삭제했습니다: ${removed}\n(남은 ${record.data.commands.length}개)`,
    flags: MessageFlags.Ephemeral,
  });
}
