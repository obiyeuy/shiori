declare module 'turndown' {
  class TurndownService {
    constructor(options?: {
      headingStyle?: 'atx' | 'setext';
      codeBlockStyle?: 'fenced' | 'indented';
      bulletListMarker?: string;
    });
    use(plugin: TurndownService.Plugin): this;
    addRule(
      name: string,
      rule: { filter: string | ((node: HTMLElement) => boolean); replacement: (content: string) => string }
    ): this;
    turndown(html: string): string;
  }
  namespace TurndownService {
    type Plugin = (service: TurndownService) => void;
  }
  export default TurndownService;
}
declare module 'turndown-plugin-gfm' {
  import type TurndownService from 'turndown';
  export const gfm: TurndownService.Plugin;
}
