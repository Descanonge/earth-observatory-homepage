
// Check protocol, whitelist, and avoid relative urls
function sanitizeUrl(url) {
    const domain = "science.nasa.gov"
    const p = new URL(url, "https://" + domain);
    if (p.protocol !== "https:") {
        throw new Error("URL protocol must be https (${p.href})");
    }
    if (!p.hostname.endsWith(domain)) {
        throw new Error(`Only URL from ${domain} are accepted (${p.href})`);
    }
    return p.href;
}

function toBytes (size) {
    const units = { B: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3 };
    const match = /^([\d.]+)\s*([A-Za-z]+$)/.exec(size.trim());
    if (!match) return 0;
    const unit = units[match[2].toUpperCase()];
    return unit ? parseFloat(match[1]) * unit : 0;
}

function pickLargestImage(adoc) {
    let best = null; // { url, size }

    const downloads = adoc.querySelector("div.hds-featured-file-list");
    if (!downloads) return;

    downloads.querySelectorAll("div.hds-file-list-row").forEach(row => {
        const specsElt = row.querySelector("div.hds-file-list-filetype p");
        const linkElt = row.querySelector("div.hds-file-list-download a");
        // skip malformed row
        if (!specsElt || !linkElt) return;

        const specs = specsElt.textContent.trim();
        const match = /([^ ]+)\s*\((.*)\)/.exec(specs);
        // skip unexpected format
        if (!match) return;

        const [, filetype, sizeStr] = match;
        // skip non images
        if (!/(jpg|jpeg|png|gif)$/i.test(filetype)) return;

        const size = toBytes(sizeStr);
        const url = linkElt.getAttribute("href");
        if (!url) return;

        if (!best || size > best.size) best = {url, size};
    })

    // sometimes there is no download button, we try the first media
    if (!best) {
        const mediaImg = adoc.querySelector("div.hds-media img");
        const src = mediaImg?.getAttribute("src");
        if (src) best = { url: src, size: Infinity };
    }

    return best?.url ?? undefined;
}

async function main() {
    const cached = await browser.storage.local.get(
        ["title", "subtitle", "article_url", "image_url", "max_width"]
    );
    document.getElementById("ve-img").src = cached.image_url;
    document.getElementById("ve-img").style.maxWidth = cached.max_width;
    document.getElementById("ve-title").textContent = cached.title;
    document.getElementById("ve-subtitle").textContent = cached.subtitle;
    document.getElementById("ve-link").href = sanitizeUrl(cached.article_url);

    const res = await fetch("https://science.nasa.gov/earth/earth-observatory/")
          .then(r => r.text());
    const doc = new DOMParser().parseFromString(res, "text/html");
    const itemDom = doc.querySelector("div.hds-content-item");

    const url = itemDom.querySelector("a").getAttribute("href");
    const article_url = sanitizeUrl(url);

    if (article_url === cached.article_url) return;

    const title = itemDom.querySelector("a.hds-content-item-heading div")
                         .textContent.trim();
    const thumbnail = itemDom.querySelector("img")
                             .getAttribute("src")
                             .split("?")[0];

    const article = await fetch(article_url).then(r => r.text());
    const adoc = new DOMParser().parseFromString(article, "text/html");

    const image_url = sanitizeUrl(pickLargestImage(adoc) ?? thumbnail);
    const subtitle = adoc.querySelector("div.excerpt p")?.textContent.trim();

    document.getElementById("ve-img").src = image_url;
    document.getElementById("ve-title").textContent = title ?? "";
    document.getElementById("ve-subtitle").textContent = subtitle ?? "";
    document.getElementById("ve-link").href = article_url;

    await browser.storage.local.set({ image_url, title, subtitle, article_url });
}

async function mainSafe() {
    try {
        await main();
    } catch (error) {
        document.getElementById("ve-subtitle").textContent = "Something went wrong :( Check browser logs";
        throw error;
    }
}

mainSafe();

// Zoom

var img = document.getElementById("ve-img");

// avoid too much zoom on smaller images
img.onload = function() {
  var max_width = `${3*img.naturalWidth}px`;
  img.style.maxWidth = max_width;
  browser.storage.local.set({"max_width": max_width});
}

var zoom_level = 100;
var cursor = "zoom-in";
var current_scroll = window.scrollY;

function resetZoom() {
  img.style.width = "100%";
  img.style.maxWidth = `${3*img.naturalWidth}px`;
  window.scroll({top: current_scroll});
}

function setZoom(event) {
  current_scroll = window.scrollY;
  img.style.width = `${zoom_level}%`;
  img.style.maxWidth = "";
  window.scroll({
    top: Math.max(0, event.offsetY * zoom_level / 100 - window.innerHeight/2),
    left: Math.max(0, event.offsetX * zoom_level / 100 - window.innerWidth/2),
  });
}

resetZoom();

// Grab to scroll
let pos = {top: 0, left: 0, x: 0, y: 0};

const mouseClick = function(event) {
  if (zoom_level > 100) {
    zoom_level = 100;
    cursor = "zoom-in";
    resetZoom()
  } else {
    // zoom at "natural" size of image, with minimum zoom of 150% for small images
    zoom_level = Math.max(150, Math.round(img.naturalWidth / window.innerWidth * 100));
    cursor = "zoom-out";
    setZoom(event);
  }
  img.style.cursor = cursor;
}

const mouseMoveHandler = function (event) {
  const dx = event.clientX - pos.x;
  const dy = event.clientY - pos.y;

  window.scroll({top: pos.top - dy, left: pos.left - dx});
  document.removeEventListener("mouseup", mouseClick);
};

const mouseUpHandler = function (event) {
  document.removeEventListener("mouseup", mouseClick);
  document.removeEventListener("mousemove", mouseMoveHandler);
  document.removeEventListener("mouseup", mouseUpHandler);

  img.style.cursor = cursor;
  img.style.removeProperty("user-select");
}

const mouseDownHandler = function (event) {
  pos = {
    left: window.scrollX,
    top: window.scrollY,
    x: event.clientX,
    y: event.clientY
  };

  document.addEventListener("mouseup", mouseClick);
  document.addEventListener("mousemove", mouseMoveHandler);
  document.addEventListener("mouseup", mouseUpHandler);
  event.preventDefault()

  img.style.cursor = "grabbing";
  img.style.userSelect = "none";
};

img.addEventListener("mousedown", mouseDownHandler);
