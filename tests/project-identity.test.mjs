import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import { test } from "node:test"

const root = new URL("../", import.meta.url)
const read = (path) => readFileSync(new URL(path, root), "utf8")
const readme = read("README.md")
const fork = "https://github.com/albinmedoc/hitster"

test("active documentation links to the fork, not GitHub Issues", () => {
    assert.ok(readme.includes(`${fork}/pulls`))
    assert.match(readme, /GitHub Issues and Discussions are disabled/)
    assert.doesNotMatch(readme, /\/hitster\/issues\b|github_username\/repo_name|github\/issues\/[^\s]+\/hitster/)

    const [active, rest] = readme.split("## Attribution")
    const [attribution, linkDefinitions] = rest.split("<!-- MARKDOWN LINKS & IMAGES -->")
    assert.doesNotMatch(active, /Timtam\/hitster|toni-barth\.online/i)
    assert.doesNotMatch(linkDefinitions, /Timtam\/hitster|toni-barth\.online/i)
    assert.match(attribution, /Toni Barth.*https:\/\/github\.com\/Timtam\/hitster/)
})

test("published container examples use the fork's GHCR tag scheme", () => {
    const image = "ghcr.io/albinmedoc/hitster"
    const examples = readme.match(/^[ \t]*(?:docker run |image: ).+$/gm) ?? []
    assert.ok(examples.includes(`docker run -p 8000:8000 ${image}:latest`))
    for (const example of examples) {
        // The locally built image is intentionally unqualified.
        if (example === "docker run -p 8000:8000 hitster") continue
        assert.ok(example.includes(`${image}:latest`), example)
    }
    assert.match(readme, /\| `sha-<short-sha>` \|/)
    assert.match(readme, /\| `v2\.3\.0` \|/)
    assert.doesNotMatch(readme, /tonironaldbarth\/hitster|\| dev \|/)

    const workflows = readdirSync(new URL(".github/workflows/", root)).filter(
        (name) => /\.ya?ml$/.test(name),
    )
    const publishing = workflows.map((name) => read(`.github/workflows/${name}`)).join("\n")
    assert.doesNotMatch(publishing, /DOCKERHUB_|tonironaldbarth\/hitster/)
    assert.match(publishing, /images: ghcr\.io\/\$\{\{ github\.repository \}\}/)
})

test("the unreleased comparison follows main without redirecting upstream history", () => {
    const changelog = read("CHANGELOG.md")
    const unreleased = changelog.match(/^\[Unreleased\]: (\S+)$/m)?.[1]
    assert.ok(unreleased?.startsWith(`${fork}/compare/`))
    assert.ok(unreleased.endsWith("...main"))
    assert.match(changelog, /https:\/\/github\.com\/Timtam\/hitster\/issues\/44\)/)
    assert.match(changelog, /https:\/\/github\.com\/Timtam\/hitster\/compare\/2025\.7\.23-2\.\.\.2025\.12\.16-1/)
})
