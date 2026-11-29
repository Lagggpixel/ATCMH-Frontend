import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("the training requirement is one prominent notice that turns into a blocking alert", () => {
    const page = source("./ApplicationPage.tsx");
    const styles = source("./ApplicationPage.module.css");
    const api = source("../dashboard/utils/ApiUtils.ts");

    assert.match(api, /throw new ApplicationRequestError\([\s\S]*body\?\.code\)/);
    assert.match(page, /mentor: "GROUND_SCHOOL_REQUIRED",\s*mock: "WRITTEN_PASS_REQUIRED"/);
    assert.match(page, /Complete Ground School or pass the IFATC Written before applying/);
    assert.match(page, /including both final mock quizzes/);
    assert.match(page, /role=\{blocked \? "alert" : undefined\}/);
    assert.match(page, /href="\/ground-school">Go to Ground School/);
    assert.doesNotMatch(page, /before applying if you still need to pass/);
    assert.match(styles, /\.eligibilityBlocked \{/);
});
