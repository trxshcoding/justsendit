import type {
  Attachment,
  CommandInteraction,
  Role,
  User,
  AnyInteractionChannel,
  ApplicationCommandOptionsWithValue,
  ApplicationCommandOptionTypes,
  ApplicationCommandTypes,
  AutocompleteInteraction,
  ComponentInteraction,
  ComponentTypes,
  CreateApplicationCommandOptions,
  ModalSubmitInteraction,
  Uncached,
} from "oceanic.js";

export type NonEmptyArray<T> = [T, ...T[]];

export enum ComponentHandlerTypes {
  MODAL,
  BUTTON,
  STRING_SELECT,
}

export interface ButtonComponentHandler {
  match: RegExp;
  type: ComponentHandlerTypes.BUTTON;
  handle: (ctx: ComponentInteraction<ComponentTypes.BUTTON>) => Promise<any>;
}
export interface StringSelectComponentHandler {
  match: RegExp;
  type: ComponentHandlerTypes.STRING_SELECT;
  handle: (ctx: ComponentInteraction<ComponentTypes.STRING_SELECT>, value: string) => Promise<any>;
}

// TODO
// type ModalValues = string | string[] | User[] | InteractionResolvedChannel[] | (User | Role)[] | Attachment[];
export interface ModalComponentHandler {
  match: RegExp;
  type: ComponentHandlerTypes.MODAL;
  handle: (ctx: ModalSubmitInteraction, values: Record<string, any>) => Promise<any>;
}

export type ComponentHandler =
  | ButtonComponentHandler
  | StringSelectComponentHandler
  | ModalComponentHandler;

export interface OptionTypeMapping {
  [ApplicationCommandOptionTypes.STRING]: string;
  [ApplicationCommandOptionTypes.INTEGER]: number;
  [ApplicationCommandOptionTypes.NUMBER]: number;
  [ApplicationCommandOptionTypes.BOOLEAN]: boolean;
  [ApplicationCommandOptionTypes.USER]: User;
  [ApplicationCommandOptionTypes.CHANNEL]: AnyInteractionChannel;
  [ApplicationCommandOptionTypes.ROLE]: Role;
  [ApplicationCommandOptionTypes.MENTIONABLE]: User | Role;
  [ApplicationCommandOptionTypes.ATTACHMENT]: Attachment;
}

export type OptionsToArgs<T extends readonly ApplicationCommandOptionsWithValue[]> = {
  [K in keyof T]: T[K] extends ApplicationCommandOptionsWithValue
    ? T[K]["type"] extends keyof OptionTypeMapping
      ? T[K]["required"] extends false
        ? OptionTypeMapping[T[K]["type"]] | undefined
        : OptionTypeMapping[T[K]["type"]]
      : never
    : never;
};

export type OptionsToObject<T extends readonly ApplicationCommandOptionsWithValue[]> =
  T extends readonly [infer First, ...infer Rest]
    ? First extends ApplicationCommandOptionsWithValue
      ? Rest extends readonly ApplicationCommandOptionsWithValue[]
        ? {
            [K in First["name"]]: First["type"] extends keyof OptionTypeMapping
              ? First["required"] extends false
                ? OptionTypeMapping[First["type"]] | undefined
                : OptionTypeMapping[First["type"]]
              : never;
          } & OptionsToObject<Rest>
        : never
      : never
    : Record<string, never>;

export interface ChatInputCommand<
  C extends typeof ApplicationCommandTypes.CHAT_INPUT,
  O extends readonly ApplicationCommandOptionsWithValue[],
> {
  name: string;
  type: C;
  description: string;
  predicate?: () => boolean;
  options?: O;
  execute: (
    ctx: CommandInteraction<AnyInteractionChannel | Uncached, C>,
    args: OptionsToObject<O>,
  ) => Promise<any>;
  componentHandlers?: ComponentHandler[];
  autocomplete?: (
    ctx: AutocompleteInteraction<AnyInteractionChannel | Uncached>,
    args: Partial<OptionsToObject<O>>,
  ) => Promise<any>;
}

export interface ContextMenuCommand<
  C extends typeof ApplicationCommandTypes.USER | typeof ApplicationCommandTypes.MESSAGE,
> {
  name: string;
  type: C;
  predicate?: () => boolean;
  execute: (ctx: CommandInteraction<AnyInteractionChannel | Uncached, C>) => Promise<any>;
  componentHandlers?: ComponentHandler[];
}

export type Command<
  C extends ApplicationCommandTypes,
  O extends readonly ApplicationCommandOptionsWithValue[],
> = C extends typeof ApplicationCommandTypes.CHAT_INPUT
  ? ChatInputCommand<C, O>
  : C extends typeof ApplicationCommandTypes.USER | typeof ApplicationCommandTypes.MESSAGE
    ? ContextMenuCommand<C>
    : never;

export type ExecuteFn = (...args: any[]) => Promise<any>;
export type CommandList = (CreateApplicationCommandOptions & {
  execute: Record<string | symbol, ExecuteFn>;
  componentHandlers: ComponentHandler[];
  autocomplete?: Record<string | symbol, ExecuteFn>;
})[];
