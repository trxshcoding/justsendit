import {
  ApplicationCommandOptionTypes,
  ApplicationCommandTypes,
  ComponentTypes,
  ButtonStyles,
  MessageFlags,
} from "oceanic.js";
import type { MessageActionRow, TextButton } from "oceanic.js";
import { registerCommand } from "../utils/commands.ts";
import { ComponentHandlerTypes } from "../types.ts";
import {
  processPickerSelection,
  formatFilesForDiscord,
  buildResponseContent,
  handleCommandError,
  handleCobaltResponse,
} from "../utils/mediaHandler.ts";
import { redirectUrl } from "../utils/urlRedirects.ts";
import { fetchFromCobalt, type CobaltPickerType } from "../services/cobalt.ts";
import { MAX_GALLERY_ITEMS, MAX_GALLERY_BUTTONS, BUTTONS_PER_ROW, COBALT_TUNNEL_LIFESPAN } from "../constants.ts";

const gallerySessions = new Map<
  string,
  {
    pickerResponse: CobaltPickerType;
    selected: Set<number>;
    message: string;
    userId: string;
  }
>();

type Context = Parameters<NonNullable<Parameters<typeof registerCommand>[0]["execute"]>>[0];

function createGalleryButtons(
  sessionId: string,
  selected: Set<number>,
  total: number,
): MessageActionRow[] {
  const rows: MessageActionRow[] = [];
  const buttonCount = Math.min(total, MAX_GALLERY_BUTTONS);

  for (let row = 0; row < Math.ceil(buttonCount / BUTTONS_PER_ROW); row++) {
    const buttons: TextButton[] = [];
    for (let col = 0; col < BUTTONS_PER_ROW; col++) {
      const index = row * BUTTONS_PER_ROW + col;
      if (index >= buttonCount) break;

      buttons.push({
        type: ComponentTypes.BUTTON,
        style: selected.has(index) ? ButtonStyles.SUCCESS : ButtonStyles.SECONDARY,
        label: `${index + 1}`,
        customID: `gallery:${sessionId}:select:${index}`,
      });
    }
    rows.push({
      type: ComponentTypes.ACTION_ROW,
      components: buttons,
    });
  }

  rows.push({
    type: ComponentTypes.ACTION_ROW,
    components: [
      {
        type: ComponentTypes.BUTTON,
        style: ButtonStyles.PRIMARY,
        label: "send!",
        customID: `gallery:${sessionId}:send`,
      },
      {
        type: ComponentTypes.BUTTON,
        style: ButtonStyles.SECONDARY,
        label: "select all",
        customID: `gallery:${sessionId}:all`,
      },
      {
        type: ComponentTypes.BUTTON,
        style: ButtonStyles.SECONDARY,
        label: "flip selection",
        customID: `gallery:${sessionId}:flip`,
      },
      {
        type: ComponentTypes.BUTTON,
        style: ButtonStyles.DANGER,
        label: "cancel",
        customID: `gallery:${sessionId}:cancel`,
      },
    ],
  });

  return rows;
}

export async function handleGalleryCommand(ctx: Context, url: string) {
  const redirectedUrl = redirectUrl(url);

  await ctx.defer();

  try {
    const response = await fetchFromCobalt({ url: redirectedUrl });

    if (response.status !== "picker") {
      const result = await handleCobaltResponse(response);

      await ctx.editOriginal({
        content: buildResponseContent(result),
        files: formatFilesForDiscord(result.files),
      });
      return;
    }

    const sessionId = `${ctx.id}-${Date.now()}`;
    gallerySessions.set(sessionId, {
      pickerResponse: response,
      selected: new Set([0]),
      message: redirectedUrl,
      userId: ctx.user.id
    });
    setTimeout(() => {
      if (gallerySessions.has(sessionId)) gallerySessions.delete(sessionId);
    }, COBALT_TUNNEL_LIFESPAN);

    const rows = createGalleryButtons(sessionId, new Set([0]), response.picker.length);

    await ctx.editOriginal({
      content: `select which attachments to send${response.picker.length > MAX_GALLERY_ITEMS ? `\n-# (max ${MAX_GALLERY_ITEMS})` : ""}`,
      components: rows,
      files: [],
    });
  } catch (error) {
    const response = handleCommandError(error, "Gallery command");
    await ctx.editOriginal(response);
  }
}

registerCommand({
  name: "gallery",
  description: "hand pick media to send from a gallery",
  type: ApplicationCommandTypes.CHAT_INPUT,
  options: [
    {
      name: "url",
      description: "link to fetch gallery from",
      type: ApplicationCommandOptionTypes.STRING,
      required: true,
    },
  ],
  execute: async (ctx, { url }) => {
    try {
      new URL(url)
    } catch {
      return ctx.reply({
        content: "doesn't look like a link to me",
        flags: MessageFlags.EPHEMERAL
      })
    }
    await handleGalleryCommand(ctx, url as string);
  },
  componentHandlers: [
    {
      match: /^gallery:([^:]+):select:(\d+)$/,
      type: ComponentHandlerTypes.BUTTON,
      handle: async (ctx) => {
        const match = ctx.data.customID.match(/^gallery:([^:]+):select:(\d+)$/);
        if (!match) return;

        const [, sessionId, indexStr] = match;
        const index = parseInt(indexStr!, 10);
        const session = gallerySessions.get(sessionId!);

        if (!session) {
          await ctx.editParent({
            content: "gallery session expired :/",
            components: []
          });
          return;
        }
        if (session.userId !== ctx.user.id) return ctx.deferUpdate();

        if (session.selected.has(index)) {
          session.selected.delete(index);
        } else if (session.selected.size < MAX_GALLERY_ITEMS) {
          session.selected.add(index);
        }

        const rows = createGalleryButtons(
          sessionId!,
          session.selected,
          session.pickerResponse.picker.length,
        );

        await ctx.editParent({
          components: rows,
        });
      },
    },
    {
      match: /^gallery:([^:]+):send$/,
      type: ComponentHandlerTypes.BUTTON,
      handle: async (ctx) => {
        const match = ctx.data.customID.match(/^gallery:([^:]+):send$/);
        if (!match) return;

        const [, sessionId] = match;
        const session = gallerySessions.get(sessionId!);

        if (!session) {
          await ctx.editParent({
            content: "gallery session expired :/",
            components: []
          });
          return;
        }
        if (session.userId !== ctx.user.id) return ctx.deferUpdate();

        const selectedIndices = [...session.selected].sort((a, b) => a - b);
        if (selectedIndices.length === 0) {
          await ctx.reply({
            content: "no items selected - please select at least one item",
            flags: MessageFlags.EPHEMERAL,
          });
          return;
        }

        await ctx.editParent({
          content: "preparing your gallery",
          components: (ctx.message.components as MessageActionRow[]).map(r => ({
            ...r,
            components: r.components.map(c => ({ ...c, disabled: true }))
          }))
        });

        try {
          const files = await processPickerSelection(session.pickerResponse, selectedIndices);

          gallerySessions.delete(sessionId!);

          await ctx.editOriginal({
            content: "",
            files: formatFilesForDiscord(files),
            components: []
          });
        } catch (error) {
          const response = handleCommandError(error, "Gallery send");
          await ctx.editOriginal({ content: response.content });
        }
      },
    },
    {
      match: /^gallery:([^:]+):all$/,
      type: ComponentHandlerTypes.BUTTON,
      handle: async (ctx) => {
        const match = ctx.data.customID.match(/^gallery:([^:]+):all$/);
        if (!match) return;

        const [, sessionId] = match;
        const session = gallerySessions.get(sessionId!);

        if (!session) {
          await ctx.editParent({
            content: "gallery session expired :/",
            components: []
          });
          return;
        }
        if (session.userId !== ctx.user.id) return ctx.deferUpdate();

        const allIndices = session.pickerResponse.picker
          .slice(0, MAX_GALLERY_ITEMS)
          .map((_, i) => i);

        session.selected = new Set(allIndices);

        const rows = createGalleryButtons(
          sessionId!,
          session.selected,
          session.pickerResponse.picker.length,
        );

        await ctx.editParent({
          components: rows,
        });
      },
    },
    {
      match: /^gallery:([^:]+):flip$/,
      type: ComponentHandlerTypes.BUTTON,
      handle: async (ctx) => {
        const match = ctx.data.customID.match(/^gallery:([^:]+):flip$/);
        if (!match) return;

        const [, sessionId] = match;
        const session = gallerySessions.get(sessionId!);

        if (!session) {
          await ctx.editParent({
            content: "gallery session expired :/",
            components: []
          });
          return;
        }
        if (session.userId !== ctx.user.id) return ctx.deferUpdate();

        const total = session.pickerResponse.picker.length;
        const newSelected = new Set<number>();

        for (let i = 0; i < Math.min(total, MAX_GALLERY_BUTTONS); i++) {
          if (!session.selected.has(i) && newSelected.size < MAX_GALLERY_ITEMS) {
            newSelected.add(i);
          }
        }

        session.selected = newSelected;

        const rows = createGalleryButtons(sessionId!, session.selected, total);

        await ctx.editParent({
          components: rows,
        });
      },
    },
    {
      match: /^gallery:([^:]+):cancel$/,
      type: ComponentHandlerTypes.BUTTON,
      handle: async (ctx) => {
        const match = ctx.data.customID.match(/^gallery:([^:]+):cancel$/);
        if (!match) return;

        const [, sessionId] = match;
        const session = gallerySessions.get(sessionId!);
        if (!session || session.userId !== ctx.user.id) return ctx.deferUpdate();

        gallerySessions.delete(sessionId!);
        await ctx.deleteOriginal();
      },
    },
  ],
});
