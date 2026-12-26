export declare const PASSWORD: string;
export declare const NCA_TOKEN: string;
export declare const PERSONAS: Record<string, Record<string, unknown>>;
export declare function personaEmail(key: string): string;
export declare function personaId(key: string): string;
export declare function seed(): Record<string, Array<Record<string, unknown>>>;
export declare const SENTINELS: Record<string, string | number>;
export declare const MARKETPLACE_IDS: { request: string; machine: string; route: string; contract: string };
