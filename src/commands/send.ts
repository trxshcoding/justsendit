import { ApplicationCommandOptionTypes, ApplicationCommandTypes, MessageFlags } from "oceanic.js";
import { registerCommand } from "../utils/commands.ts";
import {
  processMedia,
  formatFilesForDiscord,
  buildResponseContent,
  handleCommandError,
} from "../utils/mediaHandler.ts";
import { redirectUrl } from "../utils/urlRedirects.ts";

registerCommand({
  name: "send",
  description: "send media from a link",
  type: ApplicationCommandTypes.CHAT_INPUT,
  options: [
    {
      name: "url",
      description: "link to fetch media from",
      type: ApplicationCommandOptionTypes.STRING,
      required: true,
    },
    {
      name: "audio_only",
      description: "only send the audio from videos",
      type: ApplicationCommandOptionTypes.BOOLEAN,
      required: false,
    },
  ],
  execute: async (ctx, { url, audio_only }) => {
    try {
      new URL(url)
    } catch {
      return ctx.reply({
        content: "doesn't look like a link to me",
        flags: MessageFlags.EPHEMERAL
      })
    }
    const redirectedUrl = redirectUrl(url);

    await ctx.defer();
    try {
      const result = await processMedia(redirectedUrl, { audioOnly: audio_only });

      await ctx.editOriginal({
        content: buildResponseContent(result),
        files: formatFilesForDiscord(result.files),
      });
    } catch (error) {
      const response = handleCommandError(error, "Send command");
      await ctx.editOriginal(response);
    }
  },
});
