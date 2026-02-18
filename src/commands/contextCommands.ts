import { ApplicationCommandTypes, MessageFlags } from "oceanic.js";
import { registerCommand } from "../utils/commands.ts";
import { getFirstRedirectedUrl } from "../utils/urlExtractor.ts";
import {
  processMedia,
  formatFilesForDiscord,
  buildResponseContent,
  handleCommandError,
} from "../utils/mediaHandler.ts";
import { handleGalleryCommand } from "./gallery.ts";

registerCommand({
  name: "just send it!",
  type: ApplicationCommandTypes.MESSAGE,
  execute: async (ctx) => {
    const message = ctx.data.resolved.messages.first();
    if (!message) {
      await ctx.reply({
        content: "unknown message",
        flags: MessageFlags.EPHEMERAL,
      });
      return;
    }

    const url = getFirstRedirectedUrl(message.content);
    if (!url) {
      await ctx.reply({
        content: "couldn't find any links",
        flags: MessageFlags.EPHEMERAL,
      });
      return;
    }

    await ctx.defer();

    try {
      const result = await processMedia(url);

      await ctx.editOriginal({
        content: buildResponseContent(result),
        files: formatFilesForDiscord(result.files),
      });
    } catch (error) {
      const response = handleCommandError(error, "Context send command");
      await ctx.editOriginal(response);
    }
  },
});

registerCommand({
  name: "view gallery",
  type: ApplicationCommandTypes.MESSAGE,
  execute: async (ctx) => {
    const message = ctx.data.resolved.messages.first();
    if (!message) {
      await ctx.reply({
        content: "unknown message",
        flags: MessageFlags.EPHEMERAL,
      });
      return;
    }

    const url = getFirstRedirectedUrl(message.content);
    if (!url) {
      await ctx.reply({
        content: "couldn't find any links",
        flags: MessageFlags.EPHEMERAL,
      });
      return;
    }

    await handleGalleryCommand(ctx, url);
  },
});
