import test from "node:test";
import assert from "node:assert/strict";
import {parseDiscordMarkdown, parseInline, safeHref, type MdInline} from "./discord-markdown";

const text = (value: string): MdInline => ({type: "text", text: value});
const paragraph = (source: string) => {
    const blocks = parseDiscordMarkdown(source);
    assert.equal(blocks.length, 1);
    assert.equal(blocks[0].type, "paragraph");
    return (blocks[0] as {children: MdInline[]}).children;
};

test("plain text and line breaks stay as one paragraph", () => {
    assert.deepEqual(paragraph("Hello there\nsecond line\n\nafter a gap"), [text("Hello there\nsecond line\n\nafter a gap")]);
});

test("headings, subtext and their levels", () => {
    assert.deepEqual(parseDiscordMarkdown("# Big\n## Medium\n### Small\n-# tiny note"), [
        {type: "heading", level: 1, children: [text("Big")]},
        {type: "heading", level: 2, children: [text("Medium")]},
        {type: "heading", level: 3, children: [text("Small")]},
        {type: "subtext", children: [text("tiny note")]},
    ]);
    // Not headings: no space, too many hashes, or escaped.
    assert.deepEqual(paragraph("#hashtag"), [text("#hashtag")]);
    assert.deepEqual(paragraph("#### four"), [text("#### four")]);
    assert.deepEqual(paragraph("\\# literal"), [text("# literal")]);
});

test("single-line and multi-line block quotes", () => {
    assert.deepEqual(parseDiscordMarkdown("> quoted\n> **two**\nafter"), [
        {type: "quote", children: [{type: "paragraph", children: [text("quoted\n"), {type: "strong", children: [text("two")]}]}]},
        {type: "paragraph", children: [text("after")]},
    ]);
    assert.deepEqual(parseDiscordMarkdown("before\n>>> all of\nthe rest"), [
        {type: "paragraph", children: [text("before")]},
        {type: "quote", children: [{type: "paragraph", children: [text("all of\nthe rest")]}]},
    ]);
    // A quote needs a space after ">".
    assert.deepEqual(paragraph(">not a quote"), [text(">not a quote")]);
});

test("unordered, ordered and nested lists", () => {
    assert.deepEqual(parseDiscordMarkdown("- one\n* two\n  - nested"), [{
        type: "list", ordered: false, start: 1, items: [
            {children: [text("one")]},
            {children: [text("two")], sublist: {type: "list", ordered: false, start: 1, items: [{children: [text("nested")]}]}},
        ],
    }]);
    assert.deepEqual(parseDiscordMarkdown("3. third\n4. fourth"), [{
        type: "list", ordered: true, start: 3, items: [{children: [text("third")]}, {children: [text("fourth")]}],
    }]);
});

test("fenced code blocks keep their contents unparsed", () => {
    assert.deepEqual(parseDiscordMarkdown("Look:\n```js\nconst a = **b**;\n```\ndone"), [
        {type: "paragraph", children: [text("Look:")]},
        {type: "codeBlock", lang: "js", text: "const a = **b**;"},
        {type: "paragraph", children: [text("done")]},
    ]);
    assert.deepEqual(parseDiscordMarkdown("```one line```"), [{type: "codeBlock", lang: null, text: "one line"}]);
    assert.deepEqual(paragraph("```never closed"), [text("```never closed")]);
});

test("inline code, single and double backticks", () => {
    assert.deepEqual(parseInline("run `npm *test*` now"), [text("run "), {type: "code", text: "npm *test*"}, text(" now")]);
    assert.deepEqual(parseInline("``a `tick` here``"), [{type: "code", text: "a `tick` here"}]);
});

test("bold, italic, underline, bold italic and strikethrough", () => {
    assert.deepEqual(parseInline("**bold**"), [{type: "strong", children: [text("bold")]}]);
    assert.deepEqual(parseInline("*it* and _it_"), [{type: "em", children: [text("it")]}, text(" and "), {type: "em", children: [text("it")]}]);
    assert.deepEqual(parseInline("__under__"), [{type: "underline", children: [text("under")]}]);
    assert.deepEqual(parseInline("***both***"), [{type: "strong", children: [{type: "em", children: [text("both")]}]}]);
    assert.deepEqual(parseInline("___under italic___"), [{type: "underline", children: [{type: "em", children: [text("under italic")]}]}]);
    assert.deepEqual(parseInline("~~gone~~"), [{type: "strike", children: [text("gone")]}]);
    assert.deepEqual(parseInline("**bold _and italic_**"), [{type: "strong", children: [text("bold "), {type: "em", children: [text("and italic")]}]}]);
});

test("spoilers", () => {
    assert.deepEqual(parseInline("the answer is ||ILS 27R||"), [text("the answer is "), {type: "spoiler", children: [text("ILS 27R")]}]);
});

test("underscores inside words do not italicise", () => {
    assert.deepEqual(parseInline("set snake_case_name and file_name.txt"), [text("set snake_case_name and file_name.txt")]);
    assert.deepEqual(parseInline("2 * 3 * 4"), [text("2 * 3 * 4")]);
});

test("backslash escapes make markdown characters literal", () => {
    assert.deepEqual(parseInline("\\*not italic\\*"), [text("*not italic*")]);
    assert.deepEqual(parseInline("\\_\\_ \\|\\|x\\|\\| \\`y\\`"), [text("__ ||x|| `y`")]);
    assert.deepEqual(paragraph("\\- not a list"), [text("- not a list")]);
});

test("masked links allow only http and https", () => {
    assert.deepEqual(parseInline("[Charts](https://example.com/a_b)"), [{type: "link", href: "https://example.com/a_b", children: [text("Charts")]}]);
    assert.deepEqual(parseInline("[**Bold** link](<https://example.com>)"), [{type: "link", href: "https://example.com/", children: [{type: "strong", children: [text("Bold")]}, text(" link")]}]);
    for (const unsafe of ["javascript:alert(1)", "data:text/html,hi", "/relative", "ftp://example.com"]) {
        const nodes = parseInline(`[click](${unsafe})`);
        assert.ok(nodes.every(node => node.type !== "link"), unsafe);
        assert.equal(nodes.map(node => node.type === "text" ? node.text : "").join(""), `[click](${unsafe})`);
    }
    assert.equal(safeHref("javascript:alert(1)"), null);
    assert.equal(safeHref("https://example.com/x"), "https://example.com/x");
});

test("bare URLs auto-link and drop trailing punctuation", () => {
    assert.deepEqual(parseInline("see https://example.com/path_with_under, then"), [
        text("see "),
        {type: "link", href: "https://example.com/path_with_under", children: [text("https://example.com/path_with_under")]},
        text(", then"),
    ]);
    assert.deepEqual(parseInline("(https://en.wikipedia.org/wiki/A_(b))."), [
        text("("),
        {type: "link", href: "https://en.wikipedia.org/wiki/A_(b)", children: [text("https://en.wikipedia.org/wiki/A_(b)")]},
        text(")."),
    ]);
    assert.deepEqual(parseInline("<https://example.com/x>"), [{type: "link", href: "https://example.com/x", children: [text("https://example.com/x")]}]);
    assert.deepEqual(parseInline("javascript:alert(1)"), [text("javascript:alert(1)")]);
});

test("Discord mentions, emoji, commands and timestamps read as text", () => {
    assert.deepEqual(parseInline("hi <@123> <@!456> in <#789> for <@&42> <:wave:111> <a:spin:222> </quiz start:9>"), [
        text("hi "), {type: "mention", text: "@user"}, text(" "), {type: "mention", text: "@user"},
        text(" in "), {type: "mention", text: "#channel"}, text(" for "), {type: "mention", text: "@role"},
        text(" "), {type: "mention", text: ":wave:"}, text(" "), {type: "mention", text: ":spin:"},
        text(" "), {type: "mention", text: "/quiz start"},
    ]);
    assert.deepEqual(parseInline("<t:1700000000:R>"), [{type: "timestamp", seconds: 1700000000, style: "R"}]);
    assert.deepEqual(parseInline("a < b > c"), [text("a < b > c")]);
});

test("HTML in a message is only text", () => {
    assert.deepEqual(paragraph("<img src=x onerror=alert(1)> <b>hi</b>"), [text("<img src=x onerror=alert(1)> <b>hi</b>")]);
});
