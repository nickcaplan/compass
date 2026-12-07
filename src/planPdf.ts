import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import type { Brief } from './data';
import { MARKETS, OBJECTIVES, KPI_ROW_VALUES, campaignWeeks, formatDate, usd, marketLabels, weeksLabel } from './data';
import inventory from './inventory.mock.json';
import type { SourceOption } from './plannerSourceOptions';
import { selectSourceOptions, kpiRepeatsDelivery } from './plannerSourceOptions';

/** The option the user picked per tactic, keyed `${market id}|${tactic}`, as on the results page. */
export type OptionPicks = Record<string, string>;


// Plain text only: campaign names are never interpreted as HTML or PDF markup.
export function planReport(brief: Brief, { brandLogo, brandMark }: { brandLogo: string; brandMark: string }, picks: OptionPicks = {}): TDocumentDefinitions {
  const weeks = campaignWeeks(brief.start, brief.end);
  const rows = [
    ['Campaign name', brief.name || 'Untitled campaign'],
    ['Objective and KPI', brief.objectives.map(id => OBJECTIVES.find(o => o.id === id)).filter((o): o is NonNullable<typeof o> => Boolean(o)).map(o => `${o.label}: ${o.kpis.filter(k => brief.kpis.includes(k)).join(', ') || '-'}`).join('\n') || '-'],
    ['Market', marketLabels(brief.markets) || 'Not specified'],
    ['Audience', brief.audiences.join(' or ') || '-'],
    ['Budget', brief.budget !== null ? usd(brief.budget) : '-'],
    ['Campaign dates', weeks > 0 ? `${formatDate(brief.start)} to ${formatDate(brief.end)} - ${weeksLabel(weeks)}` : '-'],
  ];
  const heading = (text: string, number: string): Content => ({
    columns: [
      { width: 28, table: { widths: [22], body: [[{ text: number, bold: true, fontSize: 10, alignment: 'center', fillColor: '#ffcc00', margin: [0, 3] }]] }, layout: 'noBorders' },
      { text, style: 'section', margin: [8, 1, 0, 0] },
    ], margin: [0, 15, 0, 10], unbreakable: true,
  });
  const objectives = OBJECTIVES.filter(o => brief.objectives.includes(o.id));
  const num = (n: number) => n.toLocaleString('en-GB', { maximumFractionDigits: 2 });
  const optionCard = (row: SourceOption, label: string | null, compact = false): Content => {
    const pub = String(row.raw.Publication ?? '');
    const place = [pub.trim().toLowerCase() === row.publisher.trim().toLowerCase() ? '' : pub, row.placement].filter(Boolean).join(' - ');
    const kpi = kpiRepeatsDelivery(row) ? [] : [{ text: '    KPI: ' }, { text: row.primary_kpi + (['CTR', 'VTR'].includes(row.primary_kpi) ? ` ${num((row.raw['KPI Assumption'] as number) * 100)}%` : ''), bold: true }];
    return { unbreakable: true, margin: [compact ? 8 : 0, 0, 0, compact ? 6 : 9], stack: [
      ...(label ? [{ text: label.toUpperCase(), fontSize: 7.5, characterSpacing: 1, bold: true, margin: [0, 0, 0, 2] } as Content] : []),
      { text: `${row.publisher} - ${row.product}`, bold: true },
      ...(place && !compact ? [{ text: place, fontSize: 9 } as Content] : []),
      { text: [
        { text: 'Delivery: ' }, { text: `${num(row.expected_result)} ${row.forecast_unit}`, bold: true },
        { text: '    Cost (USD): ' }, { text: usd(row.estimated_source_cost), bold: true }, ...kpi,
      ], fontSize: 9 },
    ] };
  };
  const marketBlocks: Content[] = MARKETS.filter(m => brief.markets?.includes(m.id)).flatMap((m, mi): Content[] => {
    const result = selectSourceOptions(inventory.records, { market: m.label, objectives: objectives.map(o => ({ label: o.label, kpis: o.kpis })), kpis: brief.kpis, audiences: brief.audiences, kpiRowValues: KPI_ROW_VALUES });
    const groups = result.groups.map(g => {
      const all = [g.selected, ...g.alternatives];
      const chosen = all.find(o => o.id === picks[`${m.id}|${g.tactic}`]) ?? g.selected;
      return { ...g, chosen, changed: chosen !== g.selected, others: all.filter(o => o !== chosen) };
    });
    const cost = groups.reduce((sum, g) => sum + g.chosen.estimated_source_cost, 0);
    const word = groups.some(g => g.changed) ? 'Selected' : 'Recommended';
    return [
      { ...heading(m.label, String(mi + 2).padStart(2, '0')) as object, ...(mi === 0 ? { pageBreak: 'before' } : {}) } as Content,
      ...(groups.length ? [
        { text: `${word} options total ${usd(cost)} across ${groups.length} ${groups.length === 1 ? 'tactic' : 'tactics'}`, bold: true, margin: [0, 0, 0, 3] } as Content,
        { text: `${objectives.map(o => o.label).join(' + ')}. ${groups.length} ${word === 'Selected' ? 'chosen' : 'recommended'}, one per tactic. ${result.matchCount - groups.length} alternatives. USD. Alternatives are not counted in the total.`, fontSize: 8, margin: [0, 0, 0, 8] } as Content,
        { text: 'Recommended channels and rationale', style: 'publisher' } as Content,
        { table: { widths: [110, '*'], body: groups.map(g => [{ text: g.tactic, bold: true, fontSize: 9 }, { text: g.selected.why_tactic || g.description, fontSize: 9 }]) }, layout: { hLineWidth: (i: number) => i === 0 ? 0 : 0.5, vLineWidth: () => 0, hLineColor: () => '#cccccc', paddingLeft: () => 0, paddingRight: () => 8, paddingTop: () => 4, paddingBottom: () => 4 }, margin: [0, 0, 0, 8] } as Content,
      ] : [{ text: 'No source options match this brief. This is a data limitation, not proof that no publishers exist. No other market or objective has been substituted.', margin: [0, 0, 0, 8] } as Content]),
      ...groups.map((g): Content => ({ unbreakable: true, stack: [
        { text: g.tactic, style: 'publisher' },
        optionCard(g.chosen, g.changed ? 'Selected option' : 'Recommended option'),
        ...(g.changed ? [{ text: [{ text: 'You picked this alternative. Recommended instead: ' }, { text: `${g.selected.publisher} - ${g.selected.product}, ${num(g.selected.expected_result)} ${g.selected.forecast_unit}, ${usd(g.selected.estimated_source_cost)}`, bold: true }], fontSize: 8, margin: [0, -4, 0, 6] } as Content] : []),
        ...(g.others.length - (g.changed ? 1 : 0) > 0 ? [{ text: `${g.others.length - (g.changed ? 1 : 0)} other alternative${g.others.length - (g.changed ? 1 : 0) === 1 ? ' is' : 's are'} available on the results page.`, fontSize: 8, margin: [0, 0, 0, 6] } as Content] : []),
      ] })),
    ];
  });

  return {
    pageSize: 'A4', pageMargins: [42, 108, 42, 60],
    header: () => ({ margin: [42, 20, 42, 0], stack: [
      { table: { widths: [310, '*'], body: [[
        { fillColor: '#17171c', margin: [12, 11, 12, 11], columns: [{ image: brandMark, width: 26, margin: [0, 5, 9, 0] }, { text: 'COMPASS', font: 'Poppins', fontSize: 20, bold: true, characterSpacing: 2, color: '#ffffff', margin: [10, 6, 0, 0] }], columnGap: 3 },
        { fillColor: '#17171c', margin: [12, 11, 12, 11], image: brandLogo, fit: [72, 36], alignment: 'right' },
      ]] }, layout: 'noBorders' },
      { canvas: [{ type: 'line', x1: 0, y1: 1, x2: 64, y2: 1, lineWidth: 2, lineColor: '#ffcc00' }] },
    ] }),
    info: { title: brief.name || 'Untitled campaign', author: 'The Hybrid House', subject: 'Compass source options' },
    defaultStyle: { font: 'Roboto', fontSize: 10, lineHeight: 1.25, color: '#000000' },
    footer: (page, pages) => ({ margin: [42, 10, 42, 0], stack: [
      { text: `Compass by The Hybrid House  |  ${page} / ${pages}`, fontSize: 8, color: '#000000' },
    ] }),
    content: [
      { text: brief.name || 'Untitled campaign', font: 'Poppins', fontSize: 19, bold: true, margin: [0, 0, 0, 6] },
      { text: 'SOURCE OPTIONS', fontSize: 8, characterSpacing: 1.3, color: '#000000', margin: [0, 0, 0, 16] },
      heading('Your brief', '01'),
      { table: { widths: [92, 292], body: rows.map(([label, value]) => [
        { text: label, color: '#000000' }, { text: value, bold: true },
      ]) }, layout: { hLineWidth: () => 0, vLineWidth: () => 0, paddingLeft: () => 0, paddingRight: () => 10, paddingTop: () => 3.5, paddingBottom: () => 3.5 } },
      { text: 'One option per tactic is recommended: priority 1 first, then lowest cost. Options suit any of the audiences you chose. Budget and dates are context only. Each market is separate. All costs are in US dollars.', fontSize: 9, margin: [0, 12, 0, 0] },
      ...marketBlocks,
    ],
    styles: {
      section: { font: 'Poppins', fontSize: 13, bold: true, margin: [0, 13, 0, 8] },
      publisher: { font: 'Poppins', fontSize: 11, bold: true, margin: [0, 6, 0, 4] },
    },
  };
}

export async function downloadPlanPdf(brief: Brief, picks: OptionPicks = {}): Promise<void> {
  // Large renderer/font chunks load only on demand, never on initial page load.
  const [{ default: pdfMake }, { default: fonts }, { brandFont }, brand] = await Promise.all([
    import('pdfmake/build/pdfmake'), import('pdfmake/build/vfs_fonts'), import('./reportFont'), import('./reportBrand'),
  ]);
  pdfMake.addVirtualFileSystem({ ...fonts, 'Poppins-Bold.ttf': brandFont });
  pdfMake.addFonts({ Poppins: { normal: 'Poppins-Bold.ttf', bold: 'Poppins-Bold.ttf', italics: 'Poppins-Bold.ttf', bolditalics: 'Poppins-Bold.ttf' } });
  const blob = await pdfMake.createPdf(planReport(brief, brand, picks)).getBlob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const name = brief.name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9 _-]/g, '-').replace(/[- ]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90);
  link.download = `Compass-${name || 'plan'}.pdf`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}
