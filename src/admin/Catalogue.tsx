import { useState } from "react";
import type { AdminCategory, ProductDetails } from "./model";
import { adminRequest } from "./live-services";
import { listCategories, saveDemoCategory } from "./category-service";
import { isLiveAdmin } from "./services";
import { ErrorText, Field, Load, Panel } from "./ui";
import { useLoad, useToast } from "./ui-state";

const emptyCategory = { id: "", name: "", slug: "", parentId: "", active: true };
export function CategoryManager() {
  const state = useLoad(listCategories);
  const [category, setCategory] = useState<AdminCategory>(emptyCategory);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  return <Panel title="Categories"><Load state={state}>{categories =>
    <form className="ad-form" onSubmit={async event => {
      event.preventDefault();
      setSaving(true);
      setError("");
      const action = category.id ? "updateCategory" : "createCategory";
      if (isLiveAdmin) {
        const result = await adminRequest<AdminCategory>(action, { category }, true);
        if (result.ok === false) {
          setSaving(false);
          return setError(result.error.message);
        }
      } else {
        if (categories.some(item => item.slug === category.slug && item.id !== category.id)) {
          setSaving(false);
          return setError("Category slug already exists.");
        }
        saveDemoCategory(category);
      }
      setCategory(emptyCategory);
      setSaving(false);
      state.refresh();
      toast("Category saved");
    }}>
      <Field label="Edit category"><select value={category.id} onChange={event => setCategory(categories.find(item => item.id === event.target.value) || emptyCategory)}>
        <option value="">New category</option>{categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></Field>
      <div className="ad-fields">
        <Field label="Category name"><input required maxLength={80} value={category.name} onChange={event => setCategory({ ...category, name: event.target.value })} /></Field>
        <Field label="Category slug"><input required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={100} value={category.slug} onChange={event => setCategory({ ...category, slug: event.target.value })} /></Field>
        <Field label="Parent category"><select value={category.parentId} onChange={event => setCategory({ ...category, parentId: event.target.value })}>
          <option value="">Top level</option>{categories.filter(item => !item.parentId && item.id !== category.id).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></Field>
        <label className="ad-check"><input type="checkbox" checked={category.active} onChange={event => setCategory({ ...category, active: event.target.checked })} /> Visible when it has published products</label>
      </div>
      <div className="ad-fields">
        <Field label="Category image URL"><input type="url" value={category.image || ""} onChange={event => setCategory({ ...category, image: event.target.value })} /></Field>
        <Field label="Category description"><textarea maxLength={500} value={category.description || ""} onChange={event => setCategory({ ...category, description: event.target.value })} /></Field>
        <Field label="Navigation order"><input required type="number" min={0} max={999} value={category.order ?? 0} onChange={event => setCategory({ ...category, order: event.target.valueAsNumber })} /></Field>
        <label className="ad-check"><input type="checkbox" checked={category.navigation !== false} onChange={event => setCategory({ ...category, navigation: event.target.checked })} /> Show in navigation</label>
        {category.id && <label className="ad-check"><input type="checkbox" checked={!!category.archived} onChange={event => setCategory({ ...category, archived: event.target.checked, active: false })} /> Archived</label>}
      </div>
      <ErrorText message={error} /><div><button className="ad-primary" disabled={saving}>Save category</button></div>
    </form>
  }</Load></Panel>;
}

const catalogueFields = [
  ["videoUrl", "Demonstration video URL"], ["material", "Material"], ["grade", "Material grade"],
  ["thickness", "Thickness"], ["variantGroup", "Variant group"], ["variantLabel", "Variant label"],
  ["supplierDocumentation", "Private supplier documentation reference"],
] as const;

export function CatalogueFields({ details, change, setCategory }: {
  details: ProductDetails; change: (details: ProductDetails) => void;
  setCategory: (category: AdminCategory | undefined) => void;
}) {
  const categories = useLoad(listCategories);
  const attributes = details.attributes || [];
  const reviews = details.reviews || [];
  return <>
    <Load state={categories}>{items => items.length > 0 && <div className="ad-fields">
      <Field label="Managed category"><select value={details.categoryId || ""} onChange={event => setCategory(items.find(item => item.id === event.target.value))}>
        <option value="">Use category name</option>{items.filter(item => !item.parentId && !item.archived).map(item =>
          <option key={item.id} value={item.id}>{item.name}{item.active ? "" : " (hidden)"}</option>)}
      </select></Field>
      {details.categoryId && <Field label="Subcategory"><select value={details.subcategoryId || ""} onChange={event => change({ ...details, subcategoryId: event.target.value })}>
        <option value="">None</option>{items.filter(item => item.parentId === details.categoryId && !item.archived).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></Field>}
    </div>}</Load>
    <div className="ad-fields">
      {catalogueFields.map(([key, label]) => <Field key={key} label={label}><input type={key === "videoUrl" ? "url" : "text"}
        value={details[key] || ""} onChange={event => change({ ...details, [key]: event.target.value })} /></Field>)}
    </div>
    {([["benefits", "Product benefits"], ["packageContents", "Package contents"], ["usage", "Usage instructions"], ["care", "Care instructions"], ["warranty", "Warranty"]] as const)
      .map(([key, label]) => <Field key={key} label={label}><textarea value={details[key] || ""} onChange={event => change({ ...details, [key]: event.target.value })} /></Field>)}
    <p>To sell variants, give each variant its own product record and SKU, then use a shared variant group and a distinct label.</p>
    {attributes.map((attribute, index) => <div className="ad-fields" key={index}>
      <Field label={`Specification ${index + 1} name`}><input required maxLength={80} value={attribute.name}
        onChange={event => change({ ...details, attributes: attributes.map((item, i) => i === index ? { ...item, name: event.target.value } : item) })} /></Field>
      <Field label={`Specification ${index + 1} value`}><input required maxLength={240} value={attribute.value}
        onChange={event => change({ ...details, attributes: attributes.map((item, i) => i === index ? { ...item, value: event.target.value } : item) })} /></Field>
      <div><button type="button" onClick={() => change({ ...details, attributes: attributes.filter((_, i) => i !== index) })}>Remove specification</button></div>
    </div>)}
    <div><button type="button" disabled={attributes.length >= 20} onClick={() => change({ ...details, attributes: [...attributes, { name: "", value: "" }] })}>Add specification</button></div>
    <details>
      <summary>Approved customer reviews</summary>
      <p>Add genuine reviews you have permission to publish. The source reference stays private.</p>
      {reviews.map((review, index) => {
        const update = (patch: Partial<typeof review>) => change({
          ...details, reviews: reviews.map((item, i) => i === index ? { ...item, ...patch } : item),
        });
        return <div className="ad-fields" key={index}>
          <Field label="Public reviewer name"><input required maxLength={80} value={review.name} onChange={event => update({ name: event.target.value })} /></Field>
          <Field label="Rating"><input required type="number" min={1} max={5} value={review.rating || ""} onChange={event => update({ rating: event.target.valueAsNumber || 0 })} /></Field>
          <Field label="Review text"><textarea required maxLength={800} value={review.comment} onChange={event => update({ comment: event.target.value })} /></Field>
          <Field label="Private review source"><input required maxLength={160} value={review.source} onChange={event => update({ source: event.target.value })} /></Field>
          <div><button type="button" onClick={() => change({ ...details, reviews: reviews.filter((_, i) => i !== index) })}>Remove review</button></div>
        </div>;
      })}
      <button type="button" disabled={reviews.length >= 10} onClick={() => {
        change({ ...details, reviews: [...reviews, { name: "", rating: 0, comment: "", source: "" }] });
      }}>Add review</button>
    </details>
    {([["featured", "Feature on homepage"], ["regulated", "Regulated product"], ["approvedClaims", "Supplier documentation checked and product claims approved"]] as const)
      .map(([key, label]) => <label key={key} className="ad-check"><input type="checkbox" checked={details[key] || false} onChange={event => change({ ...details, [key]: event.target.checked })} /> {label}</label>)}
  </>;
}
