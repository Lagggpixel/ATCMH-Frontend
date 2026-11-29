/**
 * A small parser for the Markdown Discord renders in messages, so Ground School chat shows staff
 * replies the way they look in Discord. It only builds a plain tree: DiscordMarkdown.tsx turns that
 * tree into React elements, so no message text is ever injected as HTML.
 *
 * Supported: # / ## / ### headings, -# subtext, > and >>> quotes, - / * / 1. lists (indent to nest),
 * ```lang fenced code```, `code` and ``code``, **bold**, *italic* / _italic_, __underline__,
 * ***bold italic***, ~~strikethrough~~, ||spoilers||, [masked](https://links), bare http(s) URLs,
 * <https://unembedded> links, backslash escapes, and Discord mentions, emoji and timestamps
 * (shown as readable text).
 */

export type MdInline =
    | {type: "text"; text: string}
    | {type: "strong" | "em" | "underline" | "strike" | "spoiler"; children: MdInline[]}
    | {type: "code"; text: string}
    | {type: "link"; href: string; children: MdInline[]}
    | {type: "mention"; text: string}
    | {type: "timestamp"; seconds: number; style: string};

export interface MdListItem {children: MdInline[]; sublist?: MdListBlock}
export interface MdListBlock {type: "list"; ordered: boolean; start: number; items: MdListItem[]}

export type MdBlock =
    | {type: "paragraph"; children: MdInline[]}
    | {type: "heading"; level: 1 | 2 | 3; children: MdInline[]}
    | {type: "subtext"; children: MdInline[]}
    | {type: "quote"; children: MdBlock[]}
    | {type: "codeBlock"; lang: string | null; text: string}
    | MdListBlock;

/** Characters a backslash makes literal. */
const ESCAPABLE = /^\\([\\`*_~|>#\-+=[\](){}<>:@!.\/])/;
const FENCE = /```(?:([A-Za-z0-9_+#.-]+)\n)?([\s\S]*?)```/g;
const SAFE_URL = /^https?:\/\/[^\s]+$/i;

/** Only absolute http(s) URLs become links; anything else (javascript:, data:, relative) stays text. */
export function safeHref(url: string): string | null {
    if (!SAFE_URL.test(url)) return null;
    try {
        const parsed = new URL(url);
        return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.href : null;
    } catch {
        return null;
    }
}

// ---------- inline ----------

interface InlineOptions {links: boolean}

const isWordChar = (char: string | undefined) => !!char && /[\p{L}\p{N}_]/u.test(char);

/** Trims trailing punctuation from a bare URL, keeping a ")" that closes a "(" inside it. */
function trimBareUrl(url: string): string {
    let end = url.length;
    while (end > 0) {
        const char = url[end - 1];
        if (/[.,:;!?'"*_~|]/.test(char)) {
            end--;
        } else if (char === ")" || char === "]") {
            const open = char === ")" ? "(" : "[";
            const slice = url.slice(0, end);
            if (slice.split(open).length - 1 < slice.split(char).length - 1) end--;
            else break;
        } else break;
    }
    return url.slice(0, end);
}

type Delimited = {type: "strong" | "em" | "underline" | "strike" | "spoiler"; pattern: RegExp; boundary?: true};

// Order matters: ** before *, __ before _ (so ***x*** is bold italic and ___x___ underline italic).
const DELIMITED: Delimited[] = [
    {type: "strong", pattern: /^\*\*((?:\\[\s\S]|[^\\])+?)\*\*(?!\*)/},
    {type: "underline", pattern: /^__((?:\\[\s\S]|[^\\])+?)__(?!_)/},
    {type: "em", pattern: /^\*(?=\S)((?:\*\*|\\[\s\S]|\s+(?:\\[\s\S]|[^\s*\\]|\*\*)|[^\s*\\])+?)\*(?!\*)/},
    // _italic_ only at word edges, so snake_case and file_name_here stay plain.
    {type: "em", pattern: /^_((?:__|\\[\s\S]|[^\\_])+?)_(?![\p{L}\p{N}_])/u, boundary: true},
    {type: "strike", pattern: /^~~((?:\\[\s\S]|[^\\])+?)~~/},
    {type: "spoiler", pattern: /^\|\|((?:\\[\s\S]|[^\\])+?)\|\|/},
];

const SPECIAL = /[\\`*_~|[<]|https?:\/\//i;

function pushText(nodes: MdInline[], text: string) {
    const last = nodes[nodes.length - 1];
    if (last?.type === "text") last.text += text;
    else nodes.push({type: "text", text});
}

export function parseInline(source: string, options: InlineOptions = {links: true}): MdInline[] {
    const nodes: MdInline[] = [];
    let index = 0;
    while (index < source.length) {
        const rest = source.slice(index);
        const previous = source[index - 1];
        let match: RegExpMatchArray | null;

        if ((match = rest.match(ESCAPABLE))) {
            pushText(nodes, match[1]);
            index += match[0].length;
            continue;
        }
        // ``code with a ` inside`` then `code`.
        if ((match = rest.match(/^``([\s\S]*?[^`])``(?!`)/)) || (match = rest.match(/^`([^`]+)`/))) {
            const text = match[1].replace(/^ ([\s\S]*`[\s\S]*) $/, "$1");
            nodes.push({type: "code", text});
            index += match[0].length;
            continue;
        }
        if ((match = rest.match(/^<(@!?|@&|#)(\d+)>/))) {
            nodes.push({type: "mention", text: match[1] === "#" ? "#channel" : match[1] === "@&" ? "@role" : "@user"});
            index += match[0].length;
            continue;
        }
        if ((match = rest.match(/^<a?:([A-Za-z0-9_~]{2,32}):\d+>/))) {
            nodes.push({type: "mention", text: `:${match[1]}:`});
            index += match[0].length;
            continue;
        }
        if ((match = rest.match(/^<\/([\w-]+(?: [\w-]+){0,2}):\d+>/))) {
            nodes.push({type: "mention", text: `/${match[1]}`});
            index += match[0].length;
            continue;
        }
        if ((match = rest.match(/^<t:(-?\d{1,13})(?::([tTdDfFR]))?>/))) {
            nodes.push({type: "timestamp", seconds: Number(match[1]), style: match[2] ?? "f"});
            index += match[0].length;
            continue;
        }
        if (options.links && (match = rest.match(/^<(https?:\/\/[^\s>]+)>/i))) {
            const href = safeHref(match[1]);
            if (href) {
                nodes.push({type: "link", href, children: [{type: "text", text: match[1]}]});
                index += match[0].length;
                continue;
            }
        }
        if (options.links && (match = rest.match(/^\[((?:\\[\s\S]|[^\\\]\n])+)\]\(\s*<?((?:[^\s()<>]|\([^\s()<>]*\))+)>?(?:\s+"[^"]*")?\s*\)/))) {
            const href = safeHref(match[2]);
            if (href) {
                nodes.push({type: "link", href, children: parseInline(match[1], {links: false})});
                index += match[0].length;
                continue;
            }
        }
        if (options.links && !isWordChar(previous) && (match = rest.match(/^https?:\/\/[^\s<]+/i))) {
            const url = trimBareUrl(match[0]);
            const href = url.length > "https://".length ? safeHref(url) : null;
            if (href) {
                nodes.push({type: "link", href, children: [{type: "text", text: url}]});
                index += url.length;
                continue;
            }
        }
        let delimited = false;
        for (const rule of DELIMITED) {
            if (rule.boundary && isWordChar(previous)) continue;
            if ((match = rest.match(rule.pattern))) {
                nodes.push({type: rule.type, children: parseInline(match[1], options)});
                index += match[0].length;
                delimited = true;
                break;
            }
        }
        if (delimited) continue;

        // Plain text up to the next character that could start something; at least one character.
        const next = rest.slice(1).search(SPECIAL);
        const length = next === -1 ? rest.length : next + 1;
        pushText(nodes, rest.slice(0, length));
        index += length;
    }
    return nodes;
}

// ---------- blocks ----------

const LIST_ITEM = /^([ \t]*)([-*]|(\d{1,9})\.)[ \t]+(\S.*)$/;
const HEADING = /^(#{1,3})[ \t]+(\S.*)$/;
const SUBTEXT = /^-#[ \t]+(\S.*)$/;

function indentWidth(indent: string): number {
    return [...indent].reduce((width, char) => width + (char === "\t" ? 4 : 1), 0);
}

function parseList(lines: string[], start: number): {block: MdListBlock; next: number} {
    interface Raw {depth: number; ordered: boolean; number: number; text: string}
    const raw: Raw[] = [];
    let index = start;
    const firstOrdered = !!lines[start].match(LIST_ITEM)?.[3];
    while (index < lines.length) {
        const match = lines[index].match(LIST_ITEM);
        if (!match) break;
        const depth = Math.min(2, Math.floor(indentWidth(match[1]) / 2));
        const ordered = !!match[3];
        // A top-level marker of the other kind starts a new list.
        if (raw.length && depth === 0 && ordered !== firstOrdered) break;
        raw.push({depth: raw.length ? depth : 0, ordered, number: match[3] ? Number(match[3]) : 1, text: match[4]});
        index++;
    }

    const build = (from: number, depth: number): {block: MdListBlock; next: number} => {
        const block: MdListBlock = {type: "list", ordered: raw[from].ordered, start: raw[from].number, items: []};
        let at = from;
        while (at < raw.length && raw[at].depth >= depth) {
            if (raw[at].depth > depth) {
                const last = block.items[block.items.length - 1];
                const nested = build(at, raw[at].depth);
                if (last && !last.sublist) last.sublist = nested.block;
                else block.items.push({children: [], sublist: nested.block});
                at = nested.next;
                continue;
            }
            block.items.push({children: parseInline(raw[at].text)});
            at++;
        }
        return {block, next: at};
    };
    return {block: build(0, 0).block, next: index};
}

function parseLines(lines: string[], allowQuotes: boolean): MdBlock[] {
    const blocks: MdBlock[] = [];
    let paragraph: string[] = [];
    const flush = () => {
        // Blank lines next to headings, lists and quotes are spacing only.
        while (paragraph.length && paragraph[0].trim() === "") paragraph.shift();
        while (paragraph.length && paragraph[paragraph.length - 1].trim() === "") paragraph.pop();
        if (paragraph.length) blocks.push({type: "paragraph", children: parseInline(paragraph.join("\n"))});
        paragraph = [];
    };

    let index = 0;
    while (index < lines.length) {
        const line = lines[index];
        let match: RegExpMatchArray | null;

        if (allowQuotes && (line === ">>>" || /^>>>[ \t]/.test(line))) {
            flush();
            blocks.push({type: "quote", children: parseLines([line.replace(/^>>>[ \t]?/, ""), ...lines.slice(index + 1)], false)});
            return blocks;
        }
        if (allowQuotes && /^>(?:[ \t]|$)/.test(line)) {
            flush();
            const quoted: string[] = [];
            while (index < lines.length && /^>(?:[ \t]|$)/.test(lines[index])) {
                quoted.push(lines[index].replace(/^>[ \t]?/, ""));
                index++;
            }
            blocks.push({type: "quote", children: parseLines(quoted, false)});
            continue;
        }
        if ((match = line.match(HEADING))) {
            flush();
            blocks.push({type: "heading", level: match[1].length as 1 | 2 | 3, children: parseInline(match[2])});
            index++;
            continue;
        }
        if ((match = line.match(SUBTEXT))) {
            flush();
            blocks.push({type: "subtext", children: parseInline(match[1])});
            index++;
            continue;
        }
        if (LIST_ITEM.test(line)) {
            flush();
            const list = parseList(lines, index);
            blocks.push(list.block);
            index = list.next;
            continue;
        }
        paragraph.push(line);
        index++;
    }
    flush();
    return blocks;
}

/** Parses a whole Discord message into blocks. */
export function parseDiscordMarkdown(source: string): MdBlock[] {
    const text = source.replace(/\r\n?/g, "\n");
    const blocks: MdBlock[] = [];
    let last = 0;
    const addText = (segment: string) => {
        // The newline right before and after a fence belongs to the fence.
        blocks.push(...parseLines(segment.replace(/^\n/, "").replace(/\n$/, "").split("\n"), true));
    };
    for (const match of text.matchAll(FENCE)) {
        const at = match.index ?? 0;
        // A backslash right before the fence makes it literal text.
        if (at > 0 && text[at - 1] === "\\") continue;
        if (at > last) addText(text.slice(last, at));
        const body = match[2].replace(/^\n/, "").replace(/\n$/, "");
        if (body.trim() || match[1]) blocks.push({type: "codeBlock", lang: match[1] ?? null, text: body});
        last = at + match[0].length;
    }
    if (last < text.length) addText(text.slice(last));
    return blocks.filter(block => block.type !== "paragraph" || block.children.length > 0);
}
