function availableCatalogue(rows, categories) {
  const disabled = new Set(categories.filter(row => row[3] !== true || catalogueDetails(row[6]).archived).map(row => row[0]));
  const inactive = categories.filter(row => disabled.has(row[0]) || disabled.has(row[5]));
  return getProducts(rows).filter(product => !inactive.some(row =>
    [product.categoryId, product.subcategoryId].includes(row[0]) ||
    (!product.categoryId && product.category.toLowerCase() === String(row[1]).toLowerCase())));
}

function readStorefrontSettings(row) {
  const details = catalogueDetails(row?.[23]);
  const identify = (items, prefix) => (Array.isArray(items) ? items : []).filter(item => item && typeof item === "object")
    .map((item, index) => ({ ...item, id: item.id || prefix + "-" + (index + 1) }));
  return {
    ...details,
    announcementText: row?.[22] || "",
    announcementActive: details.announcementActive ?? Boolean(row?.[22]),
    banners: identify(details.banners, "legacy-banner"),
    sections: identify(details.sections, "legacy-section"),
    social: Array.isArray(details.social) ? details.social : [],
  };
}

function saveStorefront(action, input, ctx) {
  const current = readStorefrontSettings(ctx.rows.Settings[0]);
  let proposed = current;
  let bannerId;
  if (action === "updateStorefrontSettings") proposed = input.content;
  if (action === "updateHomepageSections") proposed.sections = input.sections;
  if (action === "createBanner") {
    bannerId = ctx.uuid();
    current.banners.push({ ...input.banner, id: bannerId });
  }
  if (action === "updateBanner" || action === "archiveBanner") {
    const index = current.banners.findIndex(item => item.id === input.id);
    if (index < 0) fail("NOT_FOUND", "Banner not found.");
    bannerId = input.id;
    current.banners[index] = action === "archiveBanner"
      ? { ...current.banners[index], active: false, archived: true }
      : { ...current.banners[index], ...input.banner, id: bannerId };
  }
  const content = validateStorefrontContent(proposed);
  for (const key of ["banners", "sections"]) {
    const existingItems = action === "updateStorefrontSettings" ? readStorefrontSettings(ctx.rows.Settings[0])[key] : [];
    const used = new Set(content[key].map(item => item.id).filter(Boolean));
    for (const [index, item] of content[key].entries()) {
      if (item.id) continue;
      const prior = existingItems[index]?.id;
      item.id = prior && !used.has(prior) ? prior : ctx.uuid();
      used.add(item.id);
    }
    if (used.size !== content[key].length) fail("INVALID", "Storefront item IDs must be unique.");
  }
  const { announcementText, ...details } = content;
  const json = JSON.stringify(details);
  if (json.length > 35000) fail("INVALID", "Shorten the storefront content before saving.");
  ctx.patch("Settings", 0, { 22: announcementText, 23: json });
  return bannerId ? content.banners.find(item => item.id === bannerId) : content;
}

function storefrontId(value) {
  if (typeof value !== "string" || !/^[\w-]{1,64}$/.test(value)) fail("INVALID", "Enter a valid storefront item ID.");
  return value;
}
