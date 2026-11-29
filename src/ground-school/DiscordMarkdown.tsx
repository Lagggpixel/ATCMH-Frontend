"use client";

import {useMemo, useState, type ReactNode} from "react";
import {parseDiscordMarkdown, type MdBlock, type MdInline, type MdListBlock} from "./discord-markdown";
import styles from "./GroundSchoolChatWidget.module.css";

const TIMESTAMP_FORMATS: Record<string, Intl.DateTimeFormatOptions> = {
    t: {timeStyle: "short"},
    T: {timeStyle: "medium"},
    d: {dateStyle: "short"},
    D: {dateStyle: "long"},
    f: {dateStyle: "long", timeStyle: "short"},
    F: {dateStyle: "full", timeStyle: "short"},
};

function formatTimestamp(seconds: number, style: string): string {
    const date = new Date(seconds * 1000);
    if (Number.isNaN(date.getTime())) return String(seconds);
    if (style === "R" && typeof Intl.RelativeTimeFormat === "function") {
        const diff = (date.getTime() - Date.now()) / 1000;
        const units: [Intl.RelativeTimeFormatUnit, number][] = [["year", 31536000], ["month", 2592000], ["day", 86400], ["hour", 3600], ["minute", 60], ["second", 1]];
        const [unit, size] = units.find(([, size]) => Math.abs(diff) >= size) ?? ["second", 1];
        return new Intl.RelativeTimeFormat(undefined, {numeric: "auto"}).format(Math.round(diff / size), unit);
    }
    return date.toLocaleString(undefined, TIMESTAMP_FORMATS[style] ?? TIMESTAMP_FORMATS.f);
}

function Spoiler({children}: {children: ReactNode}) {
    const [revealed, setRevealed] = useState(false);
    if (revealed) return <span className={`${styles.mdSpoiler} ${styles.mdSpoilerRevealed}`}>{children}</span>;
    return <span
        className={styles.mdSpoiler}
        role="button"
        tabIndex={0}
        aria-label="Spoiler, select to reveal"
        onClick={event => { event.preventDefault(); event.stopPropagation(); setRevealed(true); }}
        onKeyDown={event => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            setRevealed(true);
        }}
    ><span aria-hidden="true">{children}</span></span>;
}

function renderInline(nodes: MdInline[]): ReactNode[] {
    return nodes.map((node, index) => {
        switch (node.type) {
            case "text": return node.text;
            case "strong": return <strong key={index}>{renderInline(node.children)}</strong>;
            case "em": return <em key={index}>{renderInline(node.children)}</em>;
            case "underline": return <u key={index}>{renderInline(node.children)}</u>;
            case "strike": return <s key={index}>{renderInline(node.children)}</s>;
            case "spoiler": return <Spoiler key={index}>{renderInline(node.children)}</Spoiler>;
            case "code": return <code key={index} className={styles.mdCode}>{node.text}</code>;
            case "mention": return <span key={index} className={styles.mdMention}>{node.text}</span>;
            case "timestamp": return <time key={index} className={styles.mdMention} dateTime={new Date(node.seconds * 1000).toISOString()}>{formatTimestamp(node.seconds, node.style)}</time>;
            case "link": return <a key={index} href={node.href} target="_blank" rel="noopener noreferrer" className={styles.messageLink}>{renderInline(node.children)}</a>;
        }
    });
}

function renderList(list: MdListBlock, key: number): ReactNode {
    const items = list.items.map((item, index) => <li key={index}>
        {renderInline(item.children)}
        {item.sublist ? renderList(item.sublist, 0) : null}
    </li>);
    return list.ordered
        ? <ol key={key} className={styles.mdList} start={list.start === 1 ? undefined : list.start}>{items}</ol>
        : <ul key={key} className={styles.mdList}>{items}</ul>;
}

function renderBlocks(blocks: MdBlock[]): ReactNode[] {
    return blocks.map((block, index) => {
        switch (block.type) {
            case "paragraph": return <p key={index} className={styles.mdParagraph}>{renderInline(block.children)}</p>;
            case "heading": return <p key={index} className={styles.mdHeading} data-level={block.level}>{renderInline(block.children)}</p>;
            case "subtext": return <p key={index} className={styles.mdSubtext}>{renderInline(block.children)}</p>;
            case "quote": return <blockquote key={index} className={styles.mdQuote}>{renderBlocks(block.children)}</blockquote>;
            case "codeBlock": return <pre key={index} className={styles.mdCodeBlock} data-lang={block.lang ?? undefined}><code>{block.text}</code></pre>;
            case "list": return renderList(block, index);
        }
    });
}

/** Renders a chat message's Discord-style Markdown as React elements (never as raw HTML). */
export default function DiscordMarkdown({text, className}: {text: string; className?: string}) {
    const blocks = useMemo(() => parseDiscordMarkdown(text), [text]);
    return <div className={`${styles.markdown} ${className ?? ""}`}>{renderBlocks(blocks)}</div>;
}
