/// <reference types="vite/client" />

declare module 'page-flip' {
  export class PageFlip {
    constructor(element: HTMLElement, settings: Record<string, unknown>)
    loadFromHTML(items: HTMLElement[] | NodeListOf<HTMLElement>): void
    destroy(): void
    flipNext(corner?: 'top' | 'bottom'): void
    flipPrev(corner?: 'top' | 'bottom'): void
    getCurrentPageIndex(): number
    getPageCount(): number
    on(event: string, cb: (e: { data: number | string }) => void): this
  }
}

interface ImportMetaEnv {
  readonly VITE_API_BASE?: string
  readonly VITE_JAVA_API_BASE?: string
  readonly VITE_PUBLIC_PROMPT_LIBRARY_API_URL?: string
  readonly VITE_PROMPT_LIBRARY_USE_JAVA?: string
  readonly VITE_GOOGLE_CLIENT_ID?: string
  readonly VITE_ENABLE_THEME_PARSE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
