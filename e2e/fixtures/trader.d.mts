export type TraderRow = Record<string, unknown> & { id: string; title: string };
export declare const TRADER_SECRETS: Readonly<Record<"email" | "phone" | "notes" | "address" | "serial", string>>;
export declare function traderId(n: number): string;
export declare function traderListing(n: number, over?: Record<string, unknown>): TraderRow;
export declare const USED: TraderRow[];
export declare const NOT_USED: TraderRow[];
