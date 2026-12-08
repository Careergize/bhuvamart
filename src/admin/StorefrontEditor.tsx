import { useState } from "react";
import { Link } from "react-router-dom";
import { blankStorefront, sectionTypes, type StorefrontContent, type StorefrontMedia, type StorefrontSection } from "../commerce/storefront-content";
import { listCategories } from "./category-service";
import { isLiveAdmin, services } from "./services";
import { adminRequest } from "./live-services";
import { ErrorText, Field, Heading, Load, Panel } from "./ui";
import { useLoad, useToast } from "./ui-state";

let demoContent = blankStorefront;
const blankMedia = (order: number): StorefrontMedia => ({
  heading: "", description: "", image: "", mobileImage: "", buttonLabel: "", destination: "", active: false, order,
});
const fields = [
  ["heading", "Heading"], ["description", "Supporting text"], ["image", "Desktop image URL"],
  ["mobileImage", "Mobile image URL"], ["buttonLabel", "Button label"], ["destination", "Button destination"],
] as const;

function MediaFields({ item, update }: { item: StorefrontMedia; update: (patch: Partial<StorefrontMedia>) => void }) {
  return <div className="ad-fields">
    {fields.map(([key, label]) => <Field key={key} label={label}><input value={item[key]} onChange={event => update({ [key]: event.target.value })} /></Field>)}
    <Field label="Display order"><input required type="number" min={0} max={999} value={item.order}
      onChange={event => update({ order: event.target.valueAsNumber })} /></Field>
    <label className="ad-check"><input type="checkbox" checked={!!item.active} onChange={event => update({ active: event.target.checked })} /> Visible</label>
  </div>;
}
export function StorefrontEditor() {
  const state = useLoad<StorefrontContent>(() => isLiveAdmin
    ? adminRequest("getStorefrontSettings") : Promise.resolve({ ok: true, data: demoContent }));
  return <><Heading title="Storefront" description="Manage homepage content, announcements and footer information." />
    <Load state={state}>{data => <ContentForm initial={{ ...blankStorefront, ...data }} />}</Load></>;
}

function ContentForm({ initial }: { initial: StorefrontContent }) {
  const [content, setContent] = useState(initial);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const categories = useLoad(listCategories);
  const [search, setSearch] = useState("");
  const products = useLoad(() => services.products.list({ size: 100, search }), search);
  const change = (patch: Partial<StorefrontContent>) => setContent(current => ({ ...current, ...patch }));
  const replace = <T,>(items: T[], index: number, patch: Partial<T>) => items.map((item, i) => i === index ? { ...item, ...patch } : item);
  const updateSection = (index: number, patch: Partial<StorefrontSection>) => change({ sections: replace(content.sections, index, patch) });
  return <form className="ad-stack" onSubmit={async event => {
    event.preventDefault();
    setSaving(true);
    setError("");
    if (isLiveAdmin) {
      const result = await adminRequest("updateStorefrontSettings", { content }, true);
      if (result.ok === false) {
        setSaving(false);
        return setError(result.error.message);
      }
    } else demoContent = content;
    setSaving(false);
    toast("Storefront saved");
  }}>
    <Panel title="Announcement and store information"><div className="ad-form">
      <div className="ad-fields">
        <Field label="Announcement text"><input maxLength={300} value={content.announcementText} onChange={event => change({ announcementText: event.target.value })} /></Field>
        <Field label="Announcement destination"><input value={content.announcementUrl} onChange={event => change({ announcementUrl: event.target.value })} /></Field>
        <label className="ad-check"><input type="checkbox" checked={!!content.announcementActive} onChange={event => change({ announcementActive: event.target.checked })} /> Announcement active</label>
        <Field label="Tagline"><input maxLength={200} value={content.tagline} onChange={event => change({ tagline: event.target.value })} /></Field>
      </div>
      <Field label="Footer information"><textarea maxLength={1000} value={content.footer} onChange={event => change({ footer: event.target.value })} /></Field>
      {content.social.map((item, index) => <div className="ad-fields" key={index}>
        <Field label="Social link label"><input required value={item.label} onChange={event => change({ social: replace(content.social, index, { label: event.target.value }) })} /></Field>
        <Field label="Social URL"><input type="url" required value={item.url} onChange={event => change({ social: replace(content.social, index, { url: event.target.value }) })} /></Field>
        <div><button type="button" onClick={() => change({ social: content.social.filter((_, i) => i !== index) })}>Remove social link</button></div>
      </div>)}
      <div className="ad-actions">
        <button type="button" disabled={content.social.length >= 6} onClick={() => change({ social: [...content.social, { label: "", url: "" }] })}>Add social link</button>
        <Link className="ad-button" to="/admin/settings">Store name, logo and contact settings</Link>
        <Link className="ad-button" to="/admin/categories">Category navigation</Link>
      </div>
    </div></Panel>
    <Panel title="Homepage banners"><div className="ad-form">
      {content.banners.map((item, index) => <fieldset className="ad-stack" key={index}>
        <legend className="font-bold">Banner {index + 1}</legend>
        <MediaFields item={item} update={patch => change({ banners: replace(content.banners, index, patch) })} />
        <div><button type="button" onClick={() => change({ banners: content.banners.filter((_, i) => i !== index) })}>Remove banner</button></div>
      </fieldset>)}
      <div><button type="button" disabled={content.banners.length >= 8} onClick={() => change({ banners: [...content.banners, blankMedia(content.banners.length)] })}>Add banner</button></div>
    </div></Panel>
    <Panel title="Homepage sections"><div className="ad-form">
      {content.sections.map((item, index) => <fieldset className="ad-stack" key={index}>
        <legend className="font-bold">Section {index + 1}</legend>
        <Field label="Section type"><select value={item.type} onChange={event => updateSection(index, { type: event.target.value as StorefrontSection["type"], productIds: [], categoryId: "" })}>
          {Object.entries(sectionTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></Field>
        <MediaFields item={item} update={patch => updateSection(index, patch)} />
        {item.type === "category" && <Load state={categories}>{options =>
          <Field label="Selected category"><select value={item.categoryId} onChange={event => updateSection(index, { categoryId: event.target.value })}>
            <option value="">Choose a category</option>{options.filter(category => !category.archived).map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select></Field>
        }</Load>}
        {item.type === "featured" && <>
          <Field label="Find products"><input type="search" value={search} onChange={event => setSearch(event.target.value)} /></Field>
          <Load state={products}>{page => {
            const shown = page.items.filter(product => product.status !== "Archived");
            return <Field label="Selected products"><select multiple value={item.productIds} onChange={event => {
              const retained = item.productIds.filter(id => !shown.some(product => product.id === id));
              const selected = Array.from(event.target.selectedOptions, option => option.value);
              if (retained.length + selected.length <= 20) updateSection(index, { productIds: [...retained, ...selected] });
            }}>
              {shown.map(product => <option key={product.id} value={product.id}>{product.name} ({product.sku})</option>)}
            </select></Field>;
          }}</Load>
          {item.productIds.length > 0 && <div className="ad-actions"><span>{item.productIds.length} selected</span>
            <button type="button" onClick={() => updateSection(index, { productIds: [] })}>Clear selection</button></div>}
        </>}
        <div><button type="button" onClick={() => change({ sections: content.sections.filter((_, i) => i !== index) })}>Remove section</button></div>
      </fieldset>)}
      <div><button type="button" disabled={content.sections.length >= 12} onClick={() => change({ sections: [...content.sections,
        { ...blankMedia(content.sections.length), type: "featured", categoryId: "", productIds: [] }] })}>Add section</button></div>
    </div></Panel>
    <ErrorText message={error} /><div><button className="ad-primary" disabled={saving}>Save storefront</button></div>
  </form>;
}
