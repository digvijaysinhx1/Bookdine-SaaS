# BookDine Report Revalidation

**MODE: REVALIDATE**  
**Version:** 1.1  
**Date:** 7 December 2026

## Changes completed

- Accepted the prior tracked edits into a clean copy. The final DOCX has no comment parts or comment anchors, and the tracked-change helper reports zero revisions.
- Started main chapters and major sections on new pages. The DOCX keeps the 1.5-inch left binding margin, 1-inch remaining margins, Times New Roman 12-point body text, and 1.5 line spacing.
- Placed each of the 31 software screenshots (Figures 2.14–2.44) on its own page with its heading, explanation, image, and caption.
- Added plain-language explanations for the system flowchart and activity diagram, based on the displayed steps and decision branches.
- Rebuilt the PDF with updated contents page numbers, roman front-matter numbering, and Arabic numbering from Introduction. The final PDF has 86 pages, 44 figures, and 19 tables.
- Recreated the Markdown review copy and packaged its linked figure assets.

## Checks

| Check | Result | Note |
|---|---|---|
| Comments and tracked edits | PASS | No comments or revision markup remain. |
| Main-topic page starts | PASS | Page-break settings are present in the DOCX; the PDF shows the major topics on new pages. |
| One software image per page | PASS | Figures 2.14–2.44 each appear on a separate page; each page contains one image. |
| Flowchart explanations | PASS | Both descriptions follow the chart content. |
| Table of contents | PASS | Chapter page numbers match the final PDF pagination. |
| Print layout | PASS | A4 pages, spiral-binding margin, 12-point body, and 1.5 line spacing are retained. |
| PDF fonts and grayscale | PASS | Text uses embedded Times New Roman fonts. The flowchart and a screenshot page remain legible in grayscale previews. |
| Screenshot resolution | OPEN | Supplied screenshots are 1268 × 714 pixels at 5.77 inches wide, or about 220 dpi. They need higher-resolution originals to meet 300 dpi without making them smaller. |
| Native Word pagination | NOT VERIFIED | Office opened to a sign-in prompt and LibreOffice is unavailable. The DOCX page-break structure was checked; the delivered PDF was generated from that structure and visually reviewed across all 86 pages. |

## Remaining open items

- `[MISSING: author name(s)]`
- `[MISSING: student or project ID]`
- `[MISSING: institution name]`
- `[MISSING: supervisor name]`
- `[MISSING: describe the analysis, design, implementation steps, tools and versions, and repeatable evaluation method used to produce the system.]`
- `[MISSING: Add executed test results, observations, sample sizes, and supporting figures or tables. Do not report a test as passed until it has been run.]`
- `[MISSING: Add source code, raw test data, and supplementary diagrams if required by the institution.]`
- Replace the screenshots with 300-dpi originals if the institution requires 300 dpi for print.
