const GITHUB_REPO_PATH = "/repos/nicbou/nicolasbouliane.com";
const AUTHOR_NAME = "Nicolas Bouliane";
const AUTHOR_EMAIL = "contact@nicolasbouliane.com";

export default {
    async fetch(request, env) {
        if (request.method !== "POST") {
            return jsonResponse(405, { error: "Method not allowed" });
        }

        let formData;
        try {
            formData = await request.formData();
        } catch {
            return jsonResponse(400, { error: "Expected multipart/form-data" });
        }

        if (formData.get("password") !== env.NEW_POST_FORM_PASSWORD) {
            await new Promise(resolve => setTimeout(resolve, 10_000));
            return jsonResponse(401, { error: "Incorrect password" });
        }

        const noteBody = (formData.get("body") || "").trim();
        const noteImages = formData.getAll("image");
        const noteImageNames = formData.getAll("imagename");

        if (!noteBody && noteImages.length === 0) {
            return jsonResponse(400, { error: "Body or image required" });
        }

        if (noteImages.length !== noteImageNames.length) {
            return jsonResponse(400, { error: "Image count does not match image name count" });
        }

        for (const name of noteImageNames) {
            if (!name || name.includes("..") || name.includes("\\") || name.startsWith("/") || name.endsWith("/")) {
                return jsonResponse(400, { error: "Invalid image name" });
            }
        }

        for (const image of noteImages) {
            if (image.size > 25 * 1024 * 1024) {
                return jsonResponse(413, { error: "Image exceeds 25 MB limit" });
            }
        }

        try {
            const [imageTaken, noteBlob, imageBlobs] = await Promise.all([
                Promise.all(noteImageNames.map(name => imageExists(name, env.GH_PERSONAL_ACCESS_TOKEN))),
                noteBody ? addNote(noteBody, env.GH_PERSONAL_ACCESS_TOKEN) : Promise.resolve(null),
                addImages(noteImages, env.GH_PERSONAL_ACCESS_TOKEN),
            ]);

            const takenNames = noteImageNames.filter((_, i) => imageTaken[i]);
            if (takenNames.length > 0) {
                return jsonResponse(409, { error: `Image already exists: ${takenNames.join(", ")}` });
            }

            const imagePaths = noteImageNames.map(name => `content/images/${name}`);
            const notePath = noteBody ? getNotePath() : null;
            const changes = imagePaths.map((path, i) => ({ path, blob: imageBlobs[i] }));
            if (noteBlob) changes.unshift({ path: notePath, blob: noteBlob });

            const commitMessage = noteBody ? "Publish new note through upload tool" : "Upload images through upload tool";
            const newCommit = await commitChanges(changes, commitMessage, env.GH_PERSONAL_ACCESS_TOKEN);

            return jsonResponse(200, {
                note: notePath,
                images: imagePaths,
                commit_url: newCommit.html_url,
            });
        } catch (error) {
            console.error(`publish failed: ${error.message}\n${error.stack}`);
            return jsonResponse(502, { error: `Upstream error: ${error.message}` });
        }
    },
};

function getNotePath() {
    const dateParts = new Intl.DateTimeFormat("sv-SE", {
        timeZone: "Europe/Berlin",
        year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
    }).formatToParts(new Date());
    const datePart = (type) => dateParts.find(part => part.type === type).value;
    return `content/notes/${datePart("year")}-${datePart("month")}-${datePart("day")}T${datePart("hour")}${datePart("minute")}${datePart("second")}.diary.md`;
}

async function getMainRef(personalAccessToken) {
    return githubApiRequest("GET", `${GITHUB_REPO_PATH}/git/ref/heads/main`, null, personalAccessToken);
}

async function imageExists(name, personalAccessToken) {
    const encodedName = name.split("/").map(encodeURIComponent).join("/");
    const path = `${GITHUB_REPO_PATH}/contents/content/images/${encodedName}`;
    return (await githubApiRequest("GET", path, null, personalAccessToken, true)) !== null;
}

async function addNote(body, personalAccessToken) {
    const today = new Intl.DateTimeFormat("sv-SE", {
        timeZone: "Europe/Berlin",
        year: "numeric", month: "2-digit", day: "2-digit",
    }).format(new Date());
    return addFile(`---\ndate_created: ${today}\n---\n\n${body}\n`, "utf-8", personalAccessToken);
}

async function addImages(imageFiles, personalAccessToken) {
    return Promise.all(imageFiles.map(async (imageFile) => {
        return addFile(bytesToBase64(new Uint8Array(await imageFile.arrayBuffer())), "base64", personalAccessToken);
    }));
}

async function addFile(content, encoding, personalAccessToken) {
    return githubApiRequest("POST", `${GITHUB_REPO_PATH}/git/blobs`, { content, encoding }, personalAccessToken);
}

async function commitChanges(files, message, personalAccessToken) {
    const headRef = await getMainRef(personalAccessToken);
    const parentSha = headRef.object.sha;
    const parentCommit = await githubApiRequest("GET", `${GITHUB_REPO_PATH}/git/commits/${parentSha}`, null, personalAccessToken);
    const treeEntries = files.map(({ path, blob }) => ({
        path, mode: "100644", type: "blob", sha: blob.sha,
    }));
    const newTree = await githubApiRequest("POST", `${GITHUB_REPO_PATH}/git/trees`, {
        base_tree: parentCommit.tree.sha,
        tree: treeEntries,
    }, personalAccessToken);
    const author = { name: AUTHOR_NAME, email: AUTHOR_EMAIL, date: new Date().toISOString() };
    const newCommit = await githubApiRequest("POST", `${GITHUB_REPO_PATH}/git/commits`, {
        message, tree: newTree.sha, parents: [parentSha], author, committer: author,
    }, personalAccessToken);
    await githubApiRequest("PATCH", `${GITHUB_REPO_PATH}/git/refs/heads/main`, { sha: newCommit.sha }, personalAccessToken);
    return newCommit;
}

async function githubApiRequest(method, path, requestBody, personalAccessToken, allow404 = false) {
    const response = await fetch(`https://api.github.com${path}`, {
        method,
        headers: {
            "Authorization": `Bearer ${personalAccessToken}`,
            "Accept": "application/vnd.github+json",
            "User-Agent": `nicolasbouliane-publish-worker (${AUTHOR_EMAIL})`,
            "X-GitHub-Api-Version": "2022-11-28",
        },
        body: requestBody == null ? undefined : JSON.stringify(requestBody),
    });
    if (allow404 && response.status === 404) return null;
    if (!response.ok) throw new Error(`github ${method} ${path} → ${response.status}: ${await response.text()}`);
    return response.json();
}

function bytesToBase64(bytes) {
    const CHUNK_SIZE = 0x8000;
    let binaryString = "";
    for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
        binaryString += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK_SIZE));
    }
    return btoa(binaryString);
}

function jsonResponse(status, body) {
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
