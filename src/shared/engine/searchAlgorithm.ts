import type { AppState, RawMaterial } from '../types/domain';
import { calculateReorderPoint, getEligibleMaterialStock } from './algorithms';

export type ProcurementSection =
  | 'orders-stock'
  | 'suppliers'
  | 'purchases'
  | 'plant-fefo'
  | 'quality-dispatch';

export type SearchAlgorithmMode = 'HYBRID' | 'EXACT_HASH' | 'PREFIX_TRIE' | 'FUZZY';

export type SearchMatchStrategy =
  | 'HASH O(1)'
  | 'PREFIJO TRIE O(L+k)'
  | 'ÍNDICE INVERTIDO'
  | 'DIFUSO LEVENSHTEIN';

export type StockHealthTier = 'SIN_STOCK' | 'BAJO_STOCK' | 'DISPONIBLE';

export type SearchEntityKind =
  | 'MATERIAL'
  | 'ORDEN'
  | 'PROVEEDOR'
  | 'COMPRA'
  | 'PRODUCCION'
  | 'LOTE'
  | 'CALIDAD'
  | 'DESPACHO';

export interface MaterialStockSummary {
  material: RawMaterial;
  eligibleStock: number;
  availableStock: number;
  reservedStock: number;
  quarantinedStock: number;
  blockedStock: number;
  rop: number;
  coverageRatio: number;
  daysOfCover: number;
  health: StockHealthTier;
  lotsCount: number;
}

export interface SearchDocument {
  key: string;
  entityId: string;
  kind: SearchEntityKind;
  section: ProcurementSection;
  title: string;
  subtitle: string;
  statusLabel: string;
  urgency: 0 | 1 | 2 | 3; // 3 = critical (Sin stock / Bloqueado / Cuarentena), 2 = Bajo stock / Pendiente, 1 = Activo, 0 = Normal
  exactKeys: string[];
  tokens: string[];
  searchableText: string;
  meta: string;
}

export interface SearchHit {
  doc: SearchDocument;
  score: number;
  strategy: SearchMatchStrategy;
  matchedTerms: string[];
}

export interface SearchExecutionResult {
  query: string;
  mode: SearchAlgorithmMode;
  hits: SearchHit[];
  dominantStrategy: SearchMatchStrategy | 'VISTA_RAPIDA';
  durationUs: number;
  indexedDocsCount: number;
  scannedCandidates: number;
}

/**
 * Strips Spanish diacritics and normalizes text into lowercase alphanumeric tokens.
 */
export function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function tokenizeText(input: string): string[] {
  const norm = normalizeText(input);
  if (!norm) return [];
  return norm
    .split(/[^a-z0-9]+/g)
    .filter((t) => t.length > 0);
}

/**
 * Bounded Damerau-Levenshtein distance (supports adjacent transpositions like "leceh" -> "leche").
 * Returns `maxDistance + 1` early if lower bound exceeds `maxDistance`.
 */
export function boundedDamerauLevenshtein(a: string, b: string, maxDistance = 2): number {
  const lenA = a.length;
  const lenB = b.length;
  if (a === b) return 0;
  if (Math.abs(lenA - lenB) > maxDistance) return maxDistance + 1;
  if (lenA === 0) return lenB <= maxDistance ? lenB : maxDistance + 1;
  if (lenB === 0) return lenA <= maxDistance ? lenA : maxDistance + 1;

  const d: number[][] = Array.from({ length: lenA + 1 }, () => new Array<number>(lenB + 1).fill(0));
  for (let i = 0; i <= lenA; i++) d[i][0] = i;
  for (let j = 0; j <= lenB; j++) d[0][j] = j;

  for (let i = 1; i <= lenA; i++) {
    let rowMin = maxDistance + 1;
    for (let j = 1; j <= lenB; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        d[i - 1][j] + 1, // deletion
        d[i][j - 1] + 1, // insertion
        d[i - 1][j - 1] + cost // substitution
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, d[i - 2][j - 2] + 1); // transposition
      }
      d[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDistance) return maxDistance + 1;
  }

  return d[lenA][lenB];
}

// ============================================================================
// PREFIX TRIE FOR O(L + k) REAL-TIME AUTOCOMPLETE
// ============================================================================
interface TrieNode {
  children: Map<string, TrieNode>;
  docKeys: Set<string>;
}

export class PrefixTrie {
  private readonly root: TrieNode = { children: new Map(), docKeys: new Set() };

  insert(term: string, docKey: string): void {
    if (!term) return;
    let node = this.root;
    for (let i = 0; i < term.length; i++) {
      const ch = term[i];
      let next = node.children.get(ch);
      if (!next) {
        next = { children: new Map(), docKeys: new Set() };
        node.children.set(ch, next);
      }
      node = next;
    }
    node.docKeys.add(docKey);
  }

  /** Collects all document keys whose indexed tokens begin with `prefix` in O(L + k). */
  searchPrefix(prefix: string, limit = 60): Set<string> {
    const out = new Set<string>();
    if (!prefix) return out;
    let node: TrieNode | undefined = this.root;
    for (let i = 0; i < prefix.length; i++) {
      node = node.children.get(prefix[i]);
      if (!node) return out;
    }

    const stack: TrieNode[] = [node];
    while (stack.length > 0 && out.size < limit) {
      const current = stack.pop()!;
      for (const dk of current.docKeys) {
        out.add(dk);
        if (out.size >= limit) break;
      }
      for (const child of current.children.values()) {
        stack.push(child);
      }
    }
    return out;
  }
}

// ============================================================================
// STOCK HEALTH CLASSIFIER (SIN STOCK / BAJO STOCK / DISPONIBLE)
// ============================================================================
export function computeMaterialStockSummaries(state: AppState): MaterialStockSummary[] {
  return state.materials
    .map((material) => {
      const lots = state.materialLots.filter((l) => l.materialId === material.id);
      const eligibleStock = getEligibleMaterialStock(
        material.id,
        state.materialLots,
        state.currentDate
      );
      const availableStock = Math.max(0, Number((eligibleStock - material.reservedStock).toFixed(2)));
      const quarantinedStock = Number(
        lots
          .filter((l) => l.status === 'CUARENTENA')
          .reduce((sum, l) => sum + l.quantity, 0)
          .toFixed(2)
      );
      const blockedStock = Number(
        lots
          .filter(
            (l) =>
              l.status === 'BLOQUEADO' ||
              l.status === 'RECHAZADO' ||
              (l.status === 'LIBERADO' && l.expiryDate < state.currentDate)
          )
          .reduce((sum, l) => sum + l.quantity, 0)
          .toFixed(2)
      );
      const rop = calculateReorderPoint(material);
      const coverageRatio = rop > 0 ? Number((availableStock / rop).toFixed(3)) : 1;
      const daysOfCover =
        material.avgDailyDemand > 0
          ? Number((availableStock / material.avgDailyDemand).toFixed(1))
          : 0;

      let health: StockHealthTier = 'DISPONIBLE';
      if (availableStock <= 0) {
        health = 'SIN_STOCK';
      } else if (availableStock <= rop) {
        health = 'BAJO_STOCK';
      }

      return {
        material,
        eligibleStock,
        availableStock,
        reservedStock: material.reservedStock,
        quarantinedStock,
        blockedStock,
        rop,
        coverageRatio,
        daysOfCover,
        health,
        lotsCount: lots.length,
      };
    })
    .sort((a, b) => {
      const rank = { SIN_STOCK: 0, BAJO_STOCK: 1, DISPONIBLE: 2 };
      if (rank[a.health] !== rank[b.health]) return rank[a.health] - rank[b.health];
      return a.coverageRatio - b.coverageRatio;
    });
}

// ============================================================================
// MULTI-STRATEGY PROCUREMENT SEARCH INDEX
// ============================================================================
export interface ProcurementSearchIndex {
  docsByKey: Map<string, SearchDocument>;
  exactHash: Map<string, string[]>;
  invertedIndex: Map<string, Set<string>>;
  trie: PrefixTrie;
  vocabulary: string[];
  allDocs: SearchDocument[];
}

export function buildProcurementSearchIndex(state: AppState): ProcurementSearchIndex {
  const docs: SearchDocument[] = [];
  const stockSummaries = computeMaterialStockSummaries(state);
  const materialById = new Map(state.materials.map((m) => [m.id, m]));
  const productById = new Map(state.products.map((p) => [p.id, p]));
  const supplierById = new Map(state.suppliers.map((s) => [s.id, s]));

  // 1. Raw Materials & Stock Health
  for (const s of stockSummaries) {
    const statusLabel =
      s.health === 'SIN_STOCK'
        ? 'Sin stock'
        : s.health === 'BAJO_STOCK'
          ? 'Bajo stock'
          : 'Disponible';
    const semanticTags =
      s.health === 'SIN_STOCK'
        ? ['sin stock', 'agotado', 'no disponible', 'quiebre', 'faltante', 'critico', 'cero']
        : s.health === 'BAJO_STOCK'
          ? ['bajo stock', 'rop', 'reposicion', 'alerta', 'bajo minimo', 'reponer']
          : ['disponible', 'normal', 'ok', 'stock'];

    const extraTags = [
      ...(s.quarantinedStock > 0 ? ['cuarentena', 'retenido'] : []),
      ...(s.blockedStock > 0 ? ['bloqueado', 'vencido'] : []),
      s.material.perishable ? 'perecible fefo' : 'seco',
    ];

    const searchableText = [
      s.material.id,
      s.material.code,
      s.material.name,
      s.material.unit,
      statusLabel,
      ...semanticTags,
      ...extraTags,
    ].join(' ');

    docs.push({
      key: `MATERIAL:${s.material.id}`,
      entityId: s.material.id,
      kind: 'MATERIAL',
      section: 'orders-stock',
      title: s.material.name,
      subtitle: `${s.material.code} · Libre ${s.availableStock} ${s.material.unit} / ROP ${s.rop} ${s.material.unit}`,
      statusLabel,
      urgency: s.health === 'SIN_STOCK' ? 3 : s.health === 'BAJO_STOCK' ? 2 : 0,
      exactKeys: [s.material.id, s.material.code].map(normalizeText),
      tokens: Array.from(new Set(tokenizeText(searchableText))),
      searchableText: normalizeText(searchableText),
      meta: s.health === 'SIN_STOCK' ? '0 días cobertura' : `${s.daysOfCover} días cobertura`,
    });
  }

  // 2. Supermarket Orders (OCS)
  for (const order of state.orders) {
    const skus = order.lines.map((l) => l.sku);
    const prodNames = order.lines.map((l) => productById.get(l.productId)?.name ?? l.sku);
    const gtins = order.lines.map((l) => productById.get(l.productId)?.gtin ?? '');
    const totalUnits = order.lines.reduce((s, l) => s + l.quantity, 0);
    const urgency: 0 | 1 | 2 | 3 =
      order.status === 'BLOQUEADA' || order.status === 'RECHAZADA'
        ? 3
        : order.status === 'RECIBIDA' || order.priority === 'ALTA'
          ? 2
          : 1;

    const searchableText = [
      order.id,
      order.supermarketName,
      order.destinationDC,
      order.status.replace(/_/g, ' '),
      order.priority,
      ...skus,
      ...prodNames,
      ...gtins,
      order.notes ?? '',
      'orden pedido supermercado ocs',
    ].join(' ');

    docs.push({
      key: `ORDEN:${order.id}`,
      entityId: order.id,
      kind: 'ORDEN',
      section: 'orders-stock',
      title: `${order.id} — ${order.supermarketName}`,
      subtitle: `${prodNames[0] ?? ''} (${totalUnits} und) · ${order.destinationDC}`,
      statusLabel: order.status.replace(/_/g, ' '),
      urgency,
      exactKeys: [order.id, ...skus, ...gtins].filter(Boolean).map(normalizeText),
      tokens: Array.from(new Set(tokenizeText(searchableText))),
      searchableText: normalizeText(searchableText),
      meta: `Entrega ${order.requiredDate}`,
    });
  }

  // 3. Suppliers (SRM)
  for (const sup of state.suppliers) {
    const urgency: 0 | 1 | 2 | 3 =
      sup.status === 'BLOQUEADO' ? 3 : sup.otifScore < 85 ? 2 : 0;
    const searchableText = [
      sup.id,
      sup.name,
      sup.ruc,
      sup.category,
      sup.status,
      ...sup.certifications,
      sup.status === 'BLOQUEADO' ? 'bloqueado excluido no homologado' : 'homologado activo proveedor',
      sup.otifScore < 85 ? 'retraso alerta otif' : '',
    ].join(' ');

    docs.push({
      key: `PROVEEDOR:${sup.id}`,
      entityId: sup.id,
      kind: 'PROVEEDOR',
      section: 'suppliers',
      title: sup.name,
      subtitle: `${sup.id} · RUC ${sup.ruc} · ${sup.category}`,
      statusLabel: sup.status === 'HOMOLOGADO' ? 'Homologado' : sup.status === 'BLOQUEADO' ? 'Bloqueado' : 'Pendiente',
      urgency,
      exactKeys: [sup.id, sup.ruc].map(normalizeText),
      tokens: Array.from(new Set(tokenizeText(searchableText))),
      searchableText: normalizeText(searchableText),
      meta: `OTIF ${sup.otifScore}% · Calidad ${sup.qualityScore}%`,
    });
  }

  // 4. Purchase Requisitions & OCP
  for (const req of state.requisitions) {
    const mat = materialById.get(req.materialId);
    const sup = supplierById.get(req.recommendedSupplierId);
    const searchableText = [
      req.id,
      req.orderId ?? '',
      mat?.name ?? req.materialId,
      mat?.code ?? '',
      sup?.name ?? req.recommendedSupplierId,
      req.status.replace(/_/g, ' '),
      req.reason,
      'compra requisicion ocp reposicion',
    ].join(' ');

    docs.push({
      key: `COMPRA:${req.id}`,
      entityId: req.id,
      kind: 'COMPRA',
      section: 'purchases',
      title: `${req.id} — ${mat?.name ?? req.materialId}`,
      subtitle: `${req.quantity} ${mat?.unit ?? ''} · ${sup?.name ?? req.recommendedSupplierId}`,
      statusLabel: req.status.replace(/_/g, ' '),
      urgency: req.status === 'PENDIENTE_APROBACION' ? 2 : 1,
      exactKeys: [req.id].map(normalizeText),
      tokens: Array.from(new Set(tokenizeText(searchableText))),
      searchableText: normalizeText(searchableText),
      meta: `S/ ${req.totalCost.toLocaleString('es-PE', { minimumFractionDigits: 2 })}`,
    });
  }

  // 5. Production Orders & FEFO Lots
  for (const po of state.productionOrders) {
    const prod = productById.get(po.productId);
    const searchableText = [
      po.id,
      po.orderId,
      prod?.name ?? po.productId,
      prod?.sku ?? '',
      po.lineId,
      po.status.replace(/_/g, ' '),
      'planta produccion edd fefo',
    ].join(' ');

    docs.push({
      key: `PRODUCCION:${po.id}`,
      entityId: po.id,
      kind: 'PRODUCCION',
      section: 'plant-fefo',
      title: `${po.id} — ${prod?.name ?? po.productId}`,
      subtitle: `${po.quantity} und · ${po.lineId} · OCS ${po.orderId}`,
      statusLabel: po.status.replace(/_/g, ' '),
      urgency: !po.feasible ? 3 : po.status === 'PROGRAMADA' ? 2 : 1,
      exactKeys: [po.id].map(normalizeText),
      tokens: Array.from(new Set(tokenizeText(searchableText))),
      searchableText: normalizeText(searchableText),
      meta: `Meta ${po.dueDate}`,
    });
  }

  for (const lot of state.materialLots) {
    const mat = materialById.get(lot.materialId);
    const searchableText = [
      lot.id,
      lot.materialId,
      mat?.name ?? '',
      mat?.code ?? '',
      lot.status,
      lot.location,
      lot.sourceDocument,
      lot.status === 'CUARENTENA' ? 'cuarentena pendiente calidad' : '',
      lot.status === 'BLOQUEADO' ? 'bloqueado vencido' : '',
      lot.status === 'AGOTADO' ? 'agotado sin stock cero' : '',
      'lote fefo almacen',
    ].join(' ');

    docs.push({
      key: `LOTE:${lot.id}`,
      entityId: lot.id,
      kind: 'LOTE',
      section: lot.status === 'CUARENTENA' ? 'quality-dispatch' : 'plant-fefo',
      title: `${lot.id} — ${mat?.name ?? lot.materialId}`,
      subtitle: `${lot.quantity} ${mat?.unit ?? ''} · Vence ${lot.expiryDate} · ${lot.location}`,
      statusLabel: lot.status,
      urgency: lot.status === 'BLOQUEADO' || lot.status === 'AGOTADO' ? 3 : lot.status === 'CUARENTENA' ? 2 : 0,
      exactKeys: [lot.id, lot.sourceDocument].map(normalizeText),
      tokens: Array.from(new Set(tokenizeText(searchableText))),
      searchableText: normalizeText(searchableText),
      meta: `Vence ${lot.expiryDate}`,
    });
  }

  // 6. QA Inspections
  for (const qc of state.inspections) {
    const searchableText = [
      qc.id,
      qc.lotId,
      qc.relatedOrderId ?? '',
      qc.itemName,
      qc.result,
      qc.criteria,
      qc.inspector,
      qc.result === 'PENDIENTE' ? 'pendiente cuarentena inspeccion calidad qa' : 'calidad qa',
    ].join(' ');

    docs.push({
      key: `CALIDAD:${qc.id}`,
      entityId: qc.id,
      kind: 'CALIDAD',
      section: 'quality-dispatch',
      title: `${qc.id} — ${qc.itemName}`,
      subtitle: `Lote ${qc.lotId} · ${qc.inspector}`,
      statusLabel: qc.result,
      urgency: qc.result === 'PENDIENTE' ? 2 : qc.result === 'RECHAZADO' ? 3 : 0,
      exactKeys: [qc.id, qc.lotId].map(normalizeText),
      tokens: Array.from(new Set(tokenizeText(searchableText))),
      searchableText: normalizeText(searchableText),
      meta: qc.type === 'MATERIA_PRIMA' ? 'Materia Prima' : 'Producto Terminado',
    });
  }

  // 7. Dispatches / ASN
  for (const asn of state.dispatches) {
    const ssccs = asn.logisticUnits.map((u) => u.sscc);
    const searchableText = [
      asn.id,
      asn.orderId,
      asn.finishedLotId,
      asn.carrier,
      asn.destinationDC,
      asn.status,
      ...ssccs,
      'despacho asn gs1 sscc envio',
    ].join(' ');

    docs.push({
      key: `DESPACHO:${asn.id}`,
      entityId: asn.id,
      kind: 'DESPACHO',
      section: 'quality-dispatch',
      title: `${asn.id} — ${asn.orderId}`,
      subtitle: `${asn.dispatchedQty} und · ${asn.carrier}`,
      statusLabel: asn.status.replace(/_/g, ' '),
      urgency: 1,
      exactKeys: [asn.id, ...ssccs].map(normalizeText),
      tokens: Array.from(new Set(tokenizeText(searchableText))),
      searchableText: normalizeText(searchableText),
      meta: asn.dispatchDate,
    });
  }

  const docsByKey = new Map<string, SearchDocument>();
  const exactHash = new Map<string, string[]>();
  const invertedIndex = new Map<string, Set<string>>();
  const trie = new PrefixTrie();

  for (const doc of docs) {
    docsByKey.set(doc.key, doc);

    for (const ek of doc.exactKeys) {
      if (!ek) continue;
      const list = exactHash.get(ek) ?? [];
      list.push(doc.key);
      exactHash.set(ek, list);
      trie.insert(ek, doc.key);
    }

    for (const tok of doc.tokens) {
      let posting = invertedIndex.get(tok);
      if (!posting) {
        posting = new Set();
        invertedIndex.set(tok, posting);
      }
      posting.add(doc.key);
      trie.insert(tok, doc.key);
    }
  }

  return {
    docsByKey,
    exactHash,
    invertedIndex,
    trie,
    vocabulary: Array.from(invertedIndex.keys()),
    allDocs: docs,
  };
}

function nowPerf(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export function executeProcurementSearch(
  index: ProcurementSearchIndex,
  rawQuery: string,
  options?: {
    mode?: SearchAlgorithmMode;
    sectionFilter?: ProcurementSection | 'ALL';
    limit?: number;
  }
): SearchExecutionResult {
  const start = nowPerf();
  const mode = options?.mode ?? 'HYBRID';
  const sectionFilter = options?.sectionFilter ?? 'ALL';
  const limit = options?.limit ?? 14;
  const normalizedQuery = normalizeText(rawQuery);
  const queryTokens = tokenizeText(rawQuery);

  const filterSection = (doc: SearchDocument) =>
    sectionFilter === 'ALL' || doc.section === sectionFilter;

  if (!normalizedQuery) {
    const quickDocs = index.allDocs
      .filter(filterSection)
      .sort((a, b) => b.urgency - a.urgency)
      .slice(0, limit)
      .map((doc) => ({
        doc,
        score: 50 + doc.urgency * 10,
        strategy: 'HASH O(1)' as SearchMatchStrategy,
        matchedTerms: [],
      }));

    return {
      query: rawQuery,
      mode,
      hits: quickDocs,
      dominantStrategy: 'VISTA_RAPIDA',
      durationUs: Math.max(1, Math.round((nowPerf() - start) * 1000)),
      indexedDocsCount: index.allDocs.length,
      scannedCandidates: quickDocs.length,
    };
  }

  const scored = new Map<
    string,
    { score: number; strategy: SearchMatchStrategy; matchedTerms: Set<string>; hitsPerToken: number }
  >();
  let scannedCandidates = 0;

  const bump = (
    docKey: string,
    delta: number,
    strategy: SearchMatchStrategy,
    term: string,
    tokenHit = false
  ) => {
    const doc = index.docsByKey.get(docKey);
    if (!doc || !filterSection(doc)) return;
    const prev = scored.get(docKey);
    if (!prev) {
      scored.set(docKey, {
        score: delta,
        strategy,
        matchedTerms: new Set([term]),
        hitsPerToken: tokenHit ? 1 : 0,
      });
    } else {
      prev.score += delta;
      // Preserve higher-priority strategy label
      const priority: Record<SearchMatchStrategy, number> = {
        'HASH O(1)': 4,
        'PREFIJO TRIE O(L+k)': 3,
        'ÍNDICE INVERTIDO': 2,
        'DIFUSO LEVENSHTEIN': 1,
      };
      if (priority[strategy] > priority[prev.strategy]) {
        prev.strategy = strategy;
      }
      prev.matchedTerms.add(term);
      if (tokenHit) prev.hitsPerToken += 1;
    }
  };

  // Stage 1: O(1) Exact Hash Map lookup on full query (codes, IDs, SKUs, RUCs, GTINs, SSCCs)
  if (mode === 'HYBRID' || mode === 'EXACT_HASH') {
    const exactHits = index.exactHash.get(normalizedQuery);
    if (exactHits) {
      scannedCandidates += exactHits.length;
      for (const dk of exactHits) {
        bump(dk, 140, 'HASH O(1)', normalizedQuery, true);
      }
    }
    // Also check individual exact tokens in exactHash (e.g. "MAT-005" inside a query)
    for (const tok of queryTokens) {
      const tokExact = index.exactHash.get(tok);
      if (tokExact) {
        scannedCandidates += tokExact.length;
        for (const dk of tokExact) {
          bump(dk, 115, 'HASH O(1)', tok, true);
        }
      }
    }
  }

  // Stage 2: O(L + k) Prefix Trie lookup on full normalized key and per-token prefixes
  if (mode === 'HYBRID' || mode === 'PREFIX_TRIE') {
    const fullTrieMatches = index.trie.searchPrefix(normalizedQuery, 40);
    scannedCandidates += fullTrieMatches.size;
    for (const dk of fullTrieMatches) {
      bump(dk, 92, 'PREFIJO TRIE O(L+k)', normalizedQuery, true);
    }

    for (const tok of queryTokens) {
      if (tok.length < 2) continue;
      const prefixMatches = index.trie.searchPrefix(tok, 45);
      scannedCandidates += prefixMatches.size;
      for (const dk of prefixMatches) {
        bump(dk, 62, 'PREFIJO TRIE O(L+k)', tok, true);
      }
    }
  }

  // Stage 3: Inverted Token Index & Phrase boost (e.g. "sin stock", "bajo stock")
  if (mode === 'HYBRID') {
    for (const tok of queryTokens) {
      const posting = index.invertedIndex.get(tok);
      if (posting) {
        scannedCandidates += posting.size;
        for (const dk of posting) {
          bump(dk, 58, 'ÍNDICE INVERTIDO', tok, true);
        }
      }
    }

    if (queryTokens.length >= 2) {
      for (const doc of index.allDocs) {
        if (!filterSection(doc)) continue;
        if (doc.searchableText.includes(normalizedQuery)) {
          scannedCandidates += 1;
          bump(doc.key, 95, 'ÍNDICE INVERTIDO', normalizedQuery, true);
        }
      }
    }
  }

  // Stage 4: Bounded Damerau-Levenshtein Fuzzy Matcher (for typos like "leceh", "avnea", "gandera")
  const shouldRunFuzzy =
    mode === 'FUZZY' || (mode === 'HYBRID' && scored.size < 4);
  if (shouldRunFuzzy) {
    for (const tok of queryTokens) {
      if (tok.length < 3) continue;
      const maxDist = tok.length >= 5 ? 2 : 1;
      for (const vocabWord of index.vocabulary) {
        if (Math.abs(vocabWord.length - tok.length) > maxDist) continue;
        scannedCandidates += 1;
        const dist = boundedDamerauLevenshtein(tok, vocabWord, maxDist);
        if (dist > 0 && dist <= maxDist) {
          const posting = index.invertedIndex.get(vocabWord);
          if (!posting) continue;
          const fuzzyScore = dist === 1 ? 52 : 34;
          for (const dk of posting) {
            bump(dk, fuzzyScore, 'DIFUSO LEVENSHTEIN', vocabWord, true);
          }
        }
      }
    }
  }

  // Rank results: multi-token coverage bonus + direct title relevance + urgency tie-breaker
  const hits: SearchHit[] = [];
  for (const [docKey, entry] of scored.entries()) {
    const doc = index.docsByKey.get(docKey);
    if (!doc) continue;

    const multiTokenRatio =
      queryTokens.length > 1
        ? Math.min(1, entry.hitsPerToken / queryTokens.length)
        : 1;
    const normTitle = normalizeText(doc.title);
    const titleBoost = normTitle.startsWith(normalizedQuery)
      ? 36
      : normTitle.includes(normalizedQuery)
        ? 18
        : 0;

    const finalScore = Number(
      (entry.score * (0.55 + 0.45 * multiTokenRatio) + titleBoost + doc.urgency * 6).toFixed(1)
    );

    hits.push({
      doc,
      score: finalScore,
      strategy: entry.strategy,
      matchedTerms: Array.from(entry.matchedTerms),
    });
  }

  hits.sort((a, b) => b.score - a.score || b.doc.urgency - a.doc.urgency);
  const topHits = hits.slice(0, limit);
  const dominantStrategy: SearchMatchStrategy | 'VISTA_RAPIDA' =
    topHits[0]?.strategy ?? 'ÍNDICE INVERTIDO';

  return {
    query: rawQuery,
    mode,
    hits: topHits,
    dominantStrategy,
    durationUs: Math.max(1, Math.round((nowPerf() - start) * 1000)),
    indexedDocsCount: index.allDocs.length,
    scannedCandidates,
  };
}
