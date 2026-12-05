/* Whether a produce deal wears the public "In season" stamp.
   Only a real boolean true counts. A missing field, false, or any other
   value stays unchecked, so deals saved before this control existed do
   not all grow a stamp. */
var ProduceSeason = (function () {
  function isInSeason(deal) {
    return !!deal && deal.inSeason === true;
  }

  return { isInSeason: isInSeason };
})();

if (typeof module !== "undefined" && module.exports) {
  module.exports = ProduceSeason;
}
