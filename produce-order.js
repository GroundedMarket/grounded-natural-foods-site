/* Order for the public produce ad. Each deal is its own Firestore
   document. `order` is an optional number on that document. A deal with
   no saved number keeps its place in the list it arrived in (Firestore
   document-id order, which is what the ad showed before anyone rearranged
   it). Organic / conventional is a label on the deal, not a section, so
   there is one sequence for the whole ad. */
var ProduceOrder = (function () {
  function savedOrder(deal) {
    if (!deal || typeof deal !== "object") return null;
    var raw = deal.order;
    if (typeof raw === "number") return isFinite(raw) ? raw : null;
    if (typeof raw !== "string") return null;
    var trimmed = raw.trim();
    if (!trimmed) return null;
    var num = Number(trimmed);
    return isFinite(num) ? num : null;
  }

  // Deals that have a saved number are placed at that index. Deals that
  // don't are left in their current order and fill the gaps, so an ad
  // that has never been rearranged — and a newly added deal with no
  // number — does not jump to the front or drop out of the list.
  function orderProduceDeals(deals) {
    var list = Array.isArray(deals) ? deals : [];
    var unordered = [];
    var placed = [];
    list.forEach(function (deal, index) {
      var order = savedOrder(deal);
      if (order == null) unordered.push(deal);
      else placed.push({ deal: deal, order: order, index: index });
    });
    placed.sort(function (a, b) {
      if (a.order !== b.order) return a.order - b.order;
      return a.index - b.index;
    });
    var result = unordered.slice();
    var lastOrder = null;
    var lastAt = -1;
    placed.forEach(function (row) {
      var at = row.order;
      if (at < 0) at = 0;
      if (at > result.length) at = result.length;
      // Two deals can share a number (a partial save). Keep the one that
      // appeared earlier in the snapshot ahead of the later one.
      if (row.order === lastOrder && at <= lastAt) {
        at = lastAt + 1;
        if (at > result.length) at = result.length;
      }
      result.splice(at, 0, row.deal);
      lastOrder = row.order;
      lastAt = at;
    });
    return result;
  }

  // One step only, matching the Up / Down buttons. Returns a new array,
  // or null when the deal is missing or already at that end.
  function moveProduceDeal(deals, id, direction) {
    if (direction !== -1 && direction !== 1) return null;
    var list = orderProduceDeals(deals);
    var idx = -1;
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === id) {
        idx = i;
        break;
      }
    }
    var swapIdx = idx + direction;
    if (idx < 0 || swapIdx < 0 || swapIdx >= list.length) return null;
    var next = list.slice();
    var tmp = next[idx];
    next[idx] = next[swapIdx];
    next[swapIdx] = tmp;
    return next;
  }

  // Drop `draggedId` onto `targetId`. The dragged deal takes the target's
  // current slot; the deals between them shift the other way.
  function reorderProduceDeal(deals, draggedId, targetId) {
    if (draggedId == null || targetId == null || draggedId === targetId)
      return null;
    var list = orderProduceDeals(deals);
    var fromIdx = -1;
    var toIdx = -1;
    for (var i = 0; i < list.length; i++) {
      if (!list[i]) continue;
      if (list[i].id === draggedId) fromIdx = i;
      if (list[i].id === targetId) toIdx = i;
    }
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return null;
    var next = list.slice();
    var moved = next.splice(fromIdx, 1)[0];
    next.splice(toIdx, 0, moved);
    return next;
  }

  // 0, 1, 2… for the list as it should be saved. Copies each deal so the
  // caller's objects keep whatever order they already had.
  function withSequentialOrder(deals) {
    return (Array.isArray(deals) ? deals : []).map(function (deal, index) {
      var copy = Object.assign({}, deal);
      copy.order = index;
      return copy;
    });
  }

  return {
    orderProduceDeals: orderProduceDeals,
    moveProduceDeal: moveProduceDeal,
    reorderProduceDeal: reorderProduceDeal,
    withSequentialOrder: withSequentialOrder,
  };
})();

if (typeof module !== "undefined" && module.exports) {
  module.exports = ProduceOrder;
}
