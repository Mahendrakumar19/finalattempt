/**
 * Starter markup for article diagrams, styled by the `.fa-fig` rules in globals.css.
 * Used by the admin editor's "+ Diagram" menu and as examples in the Claude importer prompt.
 * Single-quoted attributes keep the examples valid inside a JSON string.
 * Add the class `fa-fig-side` to float a figure beside the text on wide screens.
 */
export const ARTICLE_FIGURES = {
  flowchart: {
    label: 'Flowchart',
    html: `<figure class='fa-fig fa-fig-side'><figcaption>How it works</figcaption><ol class='fa-flow'><li><b>Step 1</b><br>What happens first</li><li><b>Step 2</b><br>What happens next</li><li><b>Step 3</b><br>Result</li></ol></figure>`,
  },
  timeline: {
    label: 'Timeline',
    html: `<figure class='fa-fig fa-fig-side'><figcaption>Timeline</figcaption><ul class='fa-timeline'><li><b>Year</b><br>Event</li><li><b>Year</b><br>Event</li></ul></figure>`,
  },
  classification: {
    label: 'Classification',
    html: `<figure class='fa-fig'><figcaption>Classification</figcaption><ul class='fa-tree'><li><b>Group 1</b><ul><li>Point</li><li>Point</li></ul></li><li><b>Group 2</b><ul><li>Point</li><li>Point</li></ul></li></ul></figure>`,
  },
  comparison: {
    label: 'Comparison table',
    html: `<figure class='fa-fig'><figcaption>Comparison</figcaption><table><thead><tr><th>Basis</th><th>A</th><th>B</th></tr></thead><tbody><tr><td>Point</td><td>Detail</td><td>Detail</td></tr><tr><td>Point</td><td>Detail</td><td>Detail</td></tr></tbody></table></figure>`,
  },
} as const;

export type ArticleFigureKind = keyof typeof ARTICLE_FIGURES;
