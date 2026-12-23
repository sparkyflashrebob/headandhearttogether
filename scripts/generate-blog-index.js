const fs = require('fs');
const path = require('path');

const blogDir = path.join(__dirname, '../blog');
const postsDir = path.join(__dirname, '../_posts');
const outputFile = path.join(blogDir, 'index.json');

if (!fs.existsSync(postsDir)) {
    console.error(`_posts directory does not exist: ${postsDir}`);
    process.exit(1);
}

if (!fs.existsSync(blogDir)) {
    fs.mkdirSync(blogDir, { recursive: true });
}

const files = fs.readdirSync(postsDir);
const posts = [];

function parseFrontmatter(commentContent) {
    const rawLines = commentContent.replace(/\r\n/g, '\n').split('\n');
    const blocks = [];

    for (const line of rawLines) {
        const keyMatch = line.match(/^([a-zA-Z0-9_-]+):(?:\s*(.*))?$/);
        if (keyMatch && !/^\s/.test(line)) {
            blocks.push({
                key: keyMatch[1].trim().toLowerCase(),
                lines: [keyMatch[2] !== undefined ? keyMatch[2].trim() : '']
            });
        } else if (blocks.length > 0 && (/^\s+/.test(line) || line.trim() === '')) {
            blocks[blocks.length - 1].lines.push(line.trim());
        }
    }

    const result = {};
    for (const block of blocks) {
        const nonEmpty = block.lines.filter(l => l.length > 0);
        if (nonEmpty.length === 0) {
            result[block.key] = '';
            continue;
        }

        const first = nonEmpty[0];
        let value = '';
        if (first === '>-' || first === '>' || first === '|-' || first === '|') {
            // Folded / literal YAML block scalar
            value = nonEmpty.slice(1).join(' ').trim();
        } else if (nonEmpty.every(l => l.startsWith('- '))) {
            // YAML list items
            value = nonEmpty.map(l => l.slice(2).trim()).join(', ');
        } else {
            // Single-line or wrapped quoted/unquoted scalar
            value = nonEmpty
                .map(l => l.replace(/\s*\\$/, '').trim())
                .join(' ')
                .replace(/\s+/g, ' ')
                .trim();
        }

        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
            value = value.substring(1, value.length - 1).trim();
        }
        result[block.key] = value;
    }
    return result;
}

function extractExcerpt(bodyHtml) {
    const pMatches = bodyHtml.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi);
    for (const match of pMatches) {
        const text = match[1]
            .replace(/<[^>]*>/g, '')
            .replace(/&nbsp;/gi, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        if (text.length > 0) {
            if (text.length > 160) {
                return text.substring(0, 160).trim() + '...';
            }
            return text;
        }
    }
    return '';
}

function escapeHtmlAttr(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

files.forEach(file => {
    if (!file.endsWith('.html')) return;
    if (file === 'index.html') return; // ignore index list if any

    const filePath = path.join(postsDir, file);
    const content = fs.readFileSync(filePath, 'utf8');

    let title = file.replace('.html', '').replace(/-/g, ' ');
    let date = '';
    let tags = [];
    let image = 'images/Head and Heart Together logo V3 Full background.png'; // default fallback image
    let excerpt = '';
    let discussionLink = '';

    const cleanContent = content.trim();
    if (cleanContent.startsWith('<!--')) {
        const endCommentIdx = cleanContent.indexOf('-->');
        if (endCommentIdx !== -1) {
            const commentContent = cleanContent.substring(4, endCommentIdx).trim();
            const bodyHtml = cleanContent.substring(endCommentIdx + 3).trim();

            // Extract excerpt from the first non-empty paragraph
            excerpt = extractExcerpt(bodyHtml);

            // Extract image if present in the body
            const imgMatch = bodyHtml.match(/<img[^>]+src="([^">]+)"/i);
            if (imgMatch) {
                image = imgMatch[1].replace(/^(\/|\.\.\/)+/, '');
            }

            // Parse metadata (supporting multi-line YAML scalars, lists, and wrapped quotes)
            const meta = parseFrontmatter(commentContent);
            if (meta.title) {
                title = meta.title;
            }
            if (meta.date) {
                date = meta.date;
            }
            if (meta.tags) {
                tags = meta.tags
                    .split(',')
                    .map(t => t.replace(/^#/, '').trim())
                    .filter(t => t.length > 0);
            }
            if (meta.discussion_link) {
                discussionLink = meta.discussion_link;
            }

            // Write compiled redirect/OG HTML to blogDir!
            const safeTitleAttr = escapeHtmlAttr(title);
            const safeExcerptAttr = escapeHtmlAttr(excerpt || 'Read our latest blog post reflection.');
            const compiledHtml = `<!--
title: ${title}
date: ${date || '2026-07-12'}
tags: ${tags.join(', ')}
discussion_link: ${discussionLink}
-->
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>${safeTitleAttr} - Head &amp; Heart Together</title>
    
    <!-- Open Graph/Facebook Sharing Meta Tags -->
    <meta property="og:title" content="${safeTitleAttr}">
    <meta property="og:description" content="${safeExcerptAttr}">
    <meta property="og:image" content="https://headhearttogether.com/${image}">
    <meta property="og:url" content="https://headhearttogether.com/blog/${file}">
    <meta property="og:type" content="article">
    
    <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      "headline": ${JSON.stringify(title)},
      "description": ${JSON.stringify(excerpt || 'Read our latest blog post reflection.')},
      "image": "https://headhearttogether.com/${image}",
      "url": "https://headhearttogether.com/blog/${file}",
      "datePublished": "${date || '2026-07-12'}",
      "author": {
        "@type": "Organization",
        "name": "Head & Heart Together",
        "url": "https://headhearttogether.com"
      }
    }
    </script>
    
    <script>
        // Redirect human visitors to the dynamic blog view wrapper shell page
        window.location.href = "../blog.html?post=${file.replace('.html', '')}";
    </script>
</head>
<body>
    ${bodyHtml}
</body>
</html>`;
            fs.writeFileSync(path.join(blogDir, file), compiledHtml, 'utf8');
        }
    }

    posts.push({
        slug: file.replace('.html', ''),
        title,
        date: date || '2026-07-12', // default fallback date
        tags,
        image,
        excerpt: excerpt || 'Read our latest blog post reflection.'
    });
});

// Sort posts by date descending
posts.sort((a, b) => new Date(b.date) - new Date(a.date));

fs.writeFileSync(outputFile, JSON.stringify(posts, null, 2), 'utf8');
console.log(`Generated ${outputFile} with ${posts.length} posts.`);

// Generate sitemap.xml
const sitemapFile = path.join(__dirname, '../sitemap.xml');
const BASE_URL = 'https://headhearttogether.com';
let sitemapContent = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
    <url>
        <loc>${BASE_URL}/</loc>
        <priority>1.0</priority>
    </url>
    <url>
        <loc>${BASE_URL}/about.html</loc>
        <priority>0.8</priority>
    </url>
    <url>
        <loc>${BASE_URL}/events.html</loc>
        <priority>0.8</priority>
    </url>
    <url>
        <loc>${BASE_URL}/blog.html</loc>
        <priority>0.8</priority>
    </url>
    <url>
        <loc>${BASE_URL}/contact.html</loc>
        <priority>0.8</priority>
    </url>
`;

posts.forEach(post => {
    sitemapContent += `    <url>
        <loc>${BASE_URL}/blog/${post.slug}.html</loc>
        <lastmod>${post.date}</lastmod>
        <priority>0.6</priority>
    </url>\n`;
});

sitemapContent += `</urlset>`;
fs.writeFileSync(sitemapFile, sitemapContent, 'utf8');
console.log(`Generated sitemap.xml with ${posts.length + 5} URLs.`);
