/* Boar's Head product photos. A blank photoUrl on the item uses this map.
   A saved photoUrl replaces it. Lookup prefers the stable Toast item ID
   and SKU so a Toast rename cannot drop the photo. Name keys remain for
   older rows that have not been linked yet.
   Pages and filenames are listed in assets/deli-photos/sources.json. */
var DeliPhotos = (function () {
  var BY_TOAST = {
    "turkey honey maple": "assets/deli-photos/honey-maple-turkey.webp",
    "turkey ovengold": "assets/deli-photos/ovengold.webp",
    "chicken gldn clssc": "assets/deli-photos/golden-classic.webp",
    "chicken golden classic": "assets/deli-photos/golden-classic.webp",
    "golden classic": "assets/deli-photos/golden-classic.webp",
    "ham smoke master black forest": "assets/deli-photos/smokemaster-ham.webp",
    "ham sweet slice": "assets/deli-photos/sweet-slice.webp",
    "turkey hickory smoked black forest": "assets/deli-photos/hickory-black-forest-turkey.webp",
    "turkey pitcraft": "assets/deli-photos/pitcraft.webp",
    "turkey salsalito": "assets/deli-photos/salsalito.webp",
    "chicken honey bbq": "assets/deli-photos/honey-bbq-chicken.webp",
    "chicken chipotle": "assets/deli-photos/chipotle-chicken.webp",
    "chicken buffalo": "assets/deli-photos/buffalo-chicken.webp",
    "cajun turkey": "assets/deli-photos/cajun-turkey.webp",
    "pastrami beef top rnd": "assets/deli-photos/pastrami-top-round.webp",
    "london broil roast beef": "assets/deli-photos/london-broil.webp",
    "turkey all natural tuscan": "assets/deli-photos/tuscan-turkey.webp",
    "turkey pastrami": "assets/deli-photos/turkey-pastrami.webp",
    "turkey carved and served oven roastd": "assets/deli-photos/carve-and-serve-turkey.webp",
    "salami metro genoa": "assets/deli-photos/genoa-salami.webp",
    "rstbf deluxe": "assets/deli-photos/deluxe-roast-beef.webp",
    "turkey blackened": "assets/deli-photos/blackened-turkey.webp",
    "chicken everroast": "assets/deli-photos/everroast.webp",
    "firesmith chicken": "assets/deli-photos/firesmith-chicken.webp",
    "pepperoni metro": "assets/deli-photos/pepperoni.webp",
    "ham spiral sliced": "assets/deli-photos/spiral-ham.webp",
    "red romanian pastrami": "assets/deli-photos/romanian-pastrami.webp",
    "turkey mesquite": "assets/deli-photos/mesquite-turkey.webp",
    "turkey cracked pepper": "assets/deli-photos/cracked-pepper-turkey.webp",
    "chicken lemon pepper": "assets/deli-photos/lemon-pepper-chicken.webp",
    "corned beef top rnd": "assets/deli-photos/corned-beef.webp",
    "ham bourbon": "assets/deli-photos/bourbonridge-ham.webp",
    "ham honey maple": "assets/deli-photos/honey-maple-ham.webp",
    "ichiban teriyaki chicken": "assets/deli-photos/ichiban-teriyaki.webp",
    "classic rst turkey breast": "assets/deli-photos/classic-roast-turkey.webp",
    "classic roast turkey brst": "assets/deli-photos/classic-roast-turkey.webp",
    "turkey no salt ad": "assets/deli-photos/no-salt-turkey.webp",
    "colby jack": "assets/deli-photos/colby-jack.webp",
    "american yellow": "assets/deli-photos/american-yellow.webp",
    "3 pepper cojack": "assets/deli-photos/three-pepper-colby.webp",
    "lacey swiss": "assets/deli-photos/lacey-swiss.webp",
    "vermont cheddar": "assets/deli-photos/vermont-cheddar.webp",
    "havarti plain": "assets/deli-photos/havarti.webp",
    "smoked cheddar": "assets/deli-photos/smoked-cheddar.webp",
    "wisconsin smoked cheddar": "assets/deli-photos/smoked-cheddar.webp",
    "smoked wisconsin cheddar": "assets/deli-photos/smoked-cheddar.webp",
    "smoked gouda": "assets/deli-photos/smoked-gouda.webp",
    "chipotle gouda": "assets/deli-photos/chipotle-gouda.webp",
    "provolone": "assets/deli-photos/provolone.webp",
    "american white": "assets/deli-photos/american-white.webp",
    "havarti dill": "assets/deli-photos/havarti-dill.webp",
    "smoked gruyere": "assets/deli-photos/smoked-gruyere.webp",
    "monterey jack": "assets/deli-photos/monterey-jack.webp",
    "mozzarella": "assets/deli-photos/mozzarella.webp",
    "muenster": "assets/deli-photos/muenster.webp",
    "asiago mild crmy": "assets/deli-photos/asiago.webp",
    "asiago mild+crmy": "assets/deli-photos/asiago.webp",
    "montry jack jalapeno": "assets/deli-photos/pepper-jack.webp",
    "havarti jalapeno": "assets/deli-photos/havarti-jalapeno.webp",
    "colby longhorn": "assets/deli-photos/colby-longhorn.webp",
    "aged gouda": "assets/deli-photos/aged-gouda.webp"
  };

  var BY_ID = {
    "439e216a-1aeb-4f8c-89d8-eb1f5e721156": "assets/deli-photos/honey-maple-turkey.webp",
    "e10a5b77-e9eb-48ce-92a7-24adcb5fe32e": "assets/deli-photos/ovengold.webp",
    "fd01989e-35ad-4ae5-ae9c-8e8125db0173": "assets/deli-photos/golden-classic.webp",
    "ef662fe6-04db-421a-b1f7-dccfba1128e3": "assets/deli-photos/smokemaster-ham.webp",
    "59a652a0-861c-4d43-9e6e-8b9289990b69": "assets/deli-photos/sweet-slice.webp",
    "bacdd575-3467-439e-83aa-2aee0fb741b5": "assets/deli-photos/hickory-black-forest-turkey.webp",
    "719766bb-e48c-4f1c-b695-c1772df8fec8": "assets/deli-photos/pitcraft.webp",
    "dbb78c92-4d97-49c6-a8c3-275d45e12e85": "assets/deli-photos/salsalito.webp",
    "410d3da9-c2c9-4368-b941-4329c603ae80": "assets/deli-photos/honey-bbq-chicken.webp",
    "0a3b8f94-6570-4500-b37f-3dd14bcce3cd": "assets/deli-photos/chipotle-chicken.webp",
    "4621fa40-7330-4780-9e20-de7fc0ceaec2": "assets/deli-photos/buffalo-chicken.webp",
    "15997a17-9235-4298-bf30-f92e1b030a01": "assets/deli-photos/cajun-turkey.webp",
    "a6b4cbd0-e508-4fea-950a-d740800d7e86": "assets/deli-photos/pastrami-top-round.webp",
    "4ac9898e-f242-41db-a630-99b4faabfd82": "assets/deli-photos/london-broil.webp",
    "0327b2e2-cfaf-4418-b9a5-65cf08f0442e": "assets/deli-photos/tuscan-turkey.webp",
    "0f0b94e6-c1e8-4cf3-ab6c-c798f66e8336": "assets/deli-photos/turkey-pastrami.webp",
    "181bc886-32ce-4593-8209-99a22eddbf9b": "assets/deli-photos/carve-and-serve-turkey.webp",
    "24e4fc48-4452-4982-9380-8be8d8c96674": "assets/deli-photos/genoa-salami.webp",
    "28b7ba68-8a30-40b6-9392-c9e9702145ba": "assets/deli-photos/deluxe-roast-beef.webp",
    "2b93d480-0078-494e-8e94-ab979b389b0d": "assets/deli-photos/blackened-turkey.webp",
    "4acc4292-bc7c-4418-bbc9-002a68fbb0c0": "assets/deli-photos/everroast.webp",
    "5ccd67b0-9344-4830-9feb-9e99d4c687c5": "assets/deli-photos/firesmith-chicken.webp",
    "6274621f-250c-47dd-85bc-aabb274f0898": "assets/deli-photos/pepperoni.webp",
    "6d22a07f-f3fa-4648-b70b-0543288fb122": "assets/deli-photos/spiral-ham.webp",
    "94183bb2-b1aa-439b-b6c4-9267af3861a6": "assets/deli-photos/romanian-pastrami.webp",
    "a2305201-7c5b-45ca-a47f-2dc3b074a540": "assets/deli-photos/mesquite-turkey.webp",
    "a490f3b7-3996-4b89-869e-6e776a830401": "assets/deli-photos/cracked-pepper-turkey.webp",
    "aeeecf95-d6ac-40dd-8f3f-fb2771a969b9": "assets/deli-photos/lemon-pepper-chicken.webp",
    "b9439300-91c6-42e0-9f8e-4dea7a304389": "assets/deli-photos/corned-beef.webp",
    "bb02515e-38c5-4af8-a275-7381cb96619c": "assets/deli-photos/bourbonridge-ham.webp",
    "dae03a28-8724-49fa-9b8e-7422249cbaf4": "assets/deli-photos/honey-maple-ham.webp",
    "f01497cf-5f53-460d-a53e-2e0924201663": "assets/deli-photos/ichiban-teriyaki.webp",
    "f1cb4f61-fefd-468b-955a-fb4fee7da473": "assets/deli-photos/classic-roast-turkey.webp",
    "f796d95f-e2a0-4712-a3f9-d78686030ba9": "assets/deli-photos/no-salt-turkey.webp",
    "25c6d54d-bd87-49e3-84ad-0e96cc155e61": "assets/deli-photos/colby-jack.webp",
    "fe30a349-14cd-436d-bed4-5327c828136a": "assets/deli-photos/american-yellow.webp",
    "77a3bb4e-8fec-44a8-9ec3-3635e17dc1e0": "assets/deli-photos/three-pepper-colby.webp",
    "bff4c0f4-fdb8-429e-ad62-f9300702e953": "assets/deli-photos/lacey-swiss.webp",
    "3fb8c5e1-e409-4eae-a2a4-31a1d083d866": "assets/deli-photos/vermont-cheddar.webp",
    "4a40d9b9-6423-47ba-bdc0-e06f93cd6e5c": "assets/deli-photos/havarti.webp",
    "3fd7cb4b-b8fe-4cd8-ad52-fcaa536fe898": "assets/deli-photos/smoked-cheddar.webp",
    "5e83e1e0-d2dd-427f-9f96-60ace2504186": "assets/deli-photos/smoked-gouda.webp",
    "c1e2cf83-2dd8-4d47-b84a-3716dce53c2c": "assets/deli-photos/chipotle-gouda.webp",
    "14db2f5d-e3a4-40cc-b345-4c10d2747237": "assets/deli-photos/provolone.webp",
    "0b6e9abd-b66c-4de6-b973-198a98e7f056": "assets/deli-photos/american-white.webp",
    "27e8b8aa-4829-483c-b8bb-efde66e2da92": "assets/deli-photos/havarti-dill.webp",
    "365c30ff-6b43-44fe-b81f-5bf2661d252d": "assets/deli-photos/smoked-gruyere.webp",
    "36c20e60-fac9-40c8-b22c-1f2be4b57876": "assets/deli-photos/monterey-jack.webp",
    "879dd43b-c6f8-4923-874b-740710b64da9": "assets/deli-photos/mozzarella.webp",
    "932dc76e-24ed-4fbc-891c-f9d7e576dafa": "assets/deli-photos/muenster.webp",
    "cd44a621-17fc-4c73-bce4-2f161690ae96": "assets/deli-photos/asiago.webp",
    "afaf83ed-66ba-4cca-80bf-ac148e858883": "assets/deli-photos/asiago.webp",
    "cc318dae-93aa-4224-b19b-6a083023a46f": "assets/deli-photos/pepper-jack.webp",
    "dcf7ca37-570d-41c6-b915-f7f0acb77106": "assets/deli-photos/havarti-jalapeno.webp",
    "f4d4c31f-4f45-4b59-8822-43561f383139": "assets/deli-photos/colby-longhorn.webp",
    "f61dc5f0-d041-4d4b-96bc-db1602416e12": "assets/deli-photos/aged-gouda.webp"
  };

  var BY_SKU = {
    "70210": "assets/deli-photos/american-white.webp",
    "70211": "assets/deli-photos/american-yellow.webp",
    "70212": "assets/deli-photos/asiago.webp",
    "70215": "assets/deli-photos/colby-longhorn.webp",
    "70219": "assets/deli-photos/mozzarella.webp",
    "70220": "assets/deli-photos/muenster.webp",
    "70222": "assets/deli-photos/smoked-cheddar.webp",
    "70223": "assets/deli-photos/smoked-gouda.webp",
    "70224": "assets/deli-photos/smoked-gruyere.webp",
    "70226": "assets/deli-photos/corned-beef.webp",
    "70230": "assets/deli-photos/chipotle-chicken.webp",
    "70231": "assets/deli-photos/everroast.webp",
    "70232": "assets/deli-photos/golden-classic.webp",
    "70239": "assets/deli-photos/classic-roast-turkey.webp",
    "70241": "assets/deli-photos/firesmith-chicken.webp",
    "70243": "assets/deli-photos/spiral-ham.webp",
    "70244": "assets/deli-photos/bourbonridge-ham.webp",
    "70245": "assets/deli-photos/honey-maple-ham.webp",
    "70248": "assets/deli-photos/smokemaster-ham.webp",
    "70249": "assets/deli-photos/sweet-slice.webp",
    "70251": "assets/deli-photos/london-broil.webp",
    "70252": "assets/deli-photos/pepperoni.webp",
    "70253": "assets/deli-photos/romanian-pastrami.webp",
    "70254": "assets/deli-photos/deluxe-roast-beef.webp",
    "70256": "assets/deli-photos/genoa-salami.webp",
    "70257": "assets/deli-photos/tuscan-turkey.webp",
    "70260": "assets/deli-photos/blackened-turkey.webp",
    "70262": "assets/deli-photos/cracked-pepper-turkey.webp",
    "70263": "assets/deli-photos/honey-maple-turkey.webp",
    "70264": "assets/deli-photos/mesquite-turkey.webp",
    "70265": "assets/deli-photos/no-salt-turkey.webp",
    "70266": "assets/deli-photos/ovengold.webp",
    "70267": "assets/deli-photos/turkey-pastrami.webp",
    "70268": "assets/deli-photos/pitcraft.webp",
    "70967": "assets/deli-photos/pastrami-top-round.webp",
    "70968": "assets/deli-photos/pepper-jack.webp",
    "70969": "assets/deli-photos/monterey-jack.webp",
    "70992": "assets/deli-photos/havarti-dill.webp",
    "70993": "assets/deli-photos/havarti-jalapeno.webp",
    "71000": "assets/deli-photos/carve-and-serve-turkey.webp",
    "71004": "assets/deli-photos/asiago.webp",
    "71005": "assets/deli-photos/aged-gouda.webp",
    "71223": "assets/deli-photos/ichiban-teriyaki.webp",
    "71226": "assets/deli-photos/cajun-turkey.webp",
    "70259;297": "assets/deli-photos/hickory-black-forest-turkey.webp",
    "70269;284": "assets/deli-photos/salsalito.webp",
    "70250;13096": "assets/deli-photos/honey-bbq-chicken.webp",
    "71013;440": "assets/deli-photos/buffalo-chicken.webp",
    "70234;439": "assets/deli-photos/lemon-pepper-chicken.webp",
    "70214;700": "assets/deli-photos/colby-jack.webp",
    "70209;15061": "assets/deli-photos/three-pepper-colby.webp",
    "70217;670": "assets/deli-photos/lacey-swiss.webp",
    "70225;628": "assets/deli-photos/vermont-cheddar.webp",
    "70216;725": "assets/deli-photos/havarti.webp",
    "70213;15060": "assets/deli-photos/chipotle-gouda.webp",
    "70221;648": "assets/deli-photos/provolone.webp"
  };

  var ABBREV = {
    gldn: "golden",
    clssc: "classic",
    rst: "roast",
    rstbf: "roast beef",
    brst: "breast",
    rnd: "round",
    roastd: "roasted",
    natrl: "natural",
    blck: "black",
    montry: "monterey",
    crmy: "creamy"
  };

  function normalize(value) {
    return String(value || "").replace(/\s+/g, " ").trim().toLowerCase();
  }

  function foldName(value) {
    return normalize(value)
      .replace(/[^a-z0-9+& ]/g, " ")
      .split(" ")
      .filter(Boolean)
      .map(function (word) { return ABBREV[word] || word; })
      .join(" ");
  }

  var BY_FOLDED = {};
  Object.keys(BY_TOAST).forEach(function (key) {
    var folded = foldName(key);
    if (folded && !BY_FOLDED[folded]) BY_FOLDED[folded] = BY_TOAST[key];
  });

  /* Smoked Gouda's file was replaced. The old ?v=8 URL is still cached. */
  function cacheQuery(path) {
    if (path === "assets/deli-photos/smoked-gouda.webp") return "?v=9";
    return "?v=8";
  }

  function withCache(path) {
    return path ? path + cacheQuery(path) : "";
  }

  function photoFor(item) {
    if (!item) return "";
    var override = String(item.photoUrl || "").trim();
    if (override) return override;
    var byId = item.toastItemId && BY_ID[String(item.toastItemId)];
    if (byId) return withCache(byId);
    var sku = String(item.sku || "").trim();
    if (sku && BY_SKU[sku]) return withCache(BY_SKU[sku]);
    var names = [item.toastName, item.name, item.displayName];
    var i;
    for (i = 0; i < names.length; i++) {
      var key = normalize(names[i]);
      if (BY_TOAST[key]) return withCache(BY_TOAST[key]);
      var folded = foldName(names[i]);
      if (folded && BY_FOLDED[folded]) return withCache(BY_FOLDED[folded]);
    }
    return "";
  }

  return { photoFor: photoFor };
})();

if (typeof module !== "undefined" && module.exports) {
  module.exports = DeliPhotos;
}
