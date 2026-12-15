import { useState, type FormEvent } from "react";
import { Star } from "lucide-react";
import type { Product, ProductReview } from "../types";
import { commerceRequest, type ProductReview as ApiReview } from "../commerce/api";

function isReview(value: unknown): value is ApiReview {
  if (!value || typeof value !== "object") return false;
  const review = value as ApiReview;
  return typeof review.id === "string" && typeof review.name === "string" &&
    typeof review.comment === "string" && Number.isInteger(review.rating) && review.rating >= 1 && review.rating <= 5;
}

export function ProductReviews({ product }: { product: Product }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [added, setAdded] = useState<ProductReview[]>([]);
  const reviews = [...added.filter(review => !product.reviews?.some(item => item.id === review.id)), ...(product.reviews || [])];
  const average = reviews.length ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length : 0;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setError(""); setMessage("");
    if (!name.trim() || !rating || comment.trim().length < 10) {
      setError("Enter your name, choose a star rating, and write at least 10 characters."); return;
    }
    setPending(true);
    try {
      const review = product.backendId
        ? await commerceRequest("review", isReview, { productId: product.backendId, name: name.trim(), rating, comment: comment.trim() })
        : { id: crypto.randomUUID(), name: name.trim(), rating, comment: comment.trim(), date: new Date().toISOString() };
      setAdded(items => [{ id: review.id!, userName: review.name, rating: review.rating, comment: review.comment,
        date: new Date(review.date || Date.now()).toLocaleDateString("en-IN"), verifiedPurchase: false, helpfulCount: 0 }, ...items]);
      setOpen(false); setName(""); setRating(0); setComment("");
      setMessage(product.backendId ? "Thank you! Your review has been published." : "Demo review added for this preview session.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not submit your review. Please try again.");
    } finally { setPending(false); }
  }
  const inputClass = "w-full rounded-xl border border-[#C8DDD2] bg-white p-3 text-sm focus:outline-2 focus:outline-[#00545B]";
  return <section className="mt-12 border-t border-[#D9E8DF] pt-10 text-[#102F32]" aria-labelledby="reviews-heading">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <h2 id="reviews-heading" className="text-lg font-bold">Customer Ratings & Reviews</h2>
      <button type="button" aria-expanded={open} aria-controls="review-form" onClick={() => { setOpen(!open); setError(""); }} className="rounded-full border border-[#00545B] bg-white px-5 py-2 text-sm font-bold text-[#00545B]">Write a Review</button>
    </div>
    <div className="my-6 flex flex-wrap gap-8 rounded-2xl border border-[#D9E8DF] bg-white p-5">
      <div><p className="text-3xl font-bold">{average ? average.toFixed(1) : "—"} <span className="text-lg text-amber-500">★</span></p><p className="text-sm text-[#58736B]">{reviews.length} {reviews.length === 1 ? "review" : "reviews"}</p></div>
      <div className="min-w-40 flex-1 max-w-xs" aria-label="Rating distribution">{[5, 4, 3, 2, 1].map(stars => {
        const count = reviews.filter(review => review.rating === stars).length;
        return <div key={stars} className="flex items-center gap-2 text-xs"><span>{stars} ★</span><progress aria-label={`${stars} star reviews`} className="h-2 flex-1 accent-[#00545B]" value={count} max={reviews.length || 1} /><span>{count}</span></div>;
      })}</div>
    </div>
    {message && <p role="status" className="mb-4 text-sm text-emerald-700">{message}</p>}
    {error && <p role="alert" className="mb-4 text-sm text-red-700">{error}</p>}
    {open && <form id="review-form" onSubmit={submit} className="mb-6 space-y-4 rounded-2xl border border-[#D9E8DF] bg-white p-5">
      <h3 className="font-bold">Review {product.title}</h3>
      <fieldset disabled={pending} className="space-y-4">
        <div><label htmlFor="review-name" className="mb-1 block text-sm font-semibold">Your name</label><input autoFocus id="review-name" autoComplete="name" required maxLength={80} value={name} onChange={event => setName(event.target.value)} className={inputClass} /></div>
        <fieldset><legend className="text-sm font-semibold">Your rating</legend><div className="mt-2 flex gap-2">{[1, 2, 3, 4, 5].map(stars => <label key={stars} className="cursor-pointer rounded p-1 focus-within:outline-2 focus-within:outline-[#00545B]"><input className="sr-only" type="radio" name="review-rating" required value={stars} checked={rating === stars} onChange={() => setRating(stars)} aria-label={`${stars} ${stars === 1 ? "star" : "stars"}`} /><Star aria-hidden="true" size={28} className={stars <= rating ? "fill-amber-400 text-amber-400" : "text-stone-300"} /></label>)}</div></fieldset>
        <div><label htmlFor="review-comment" className="mb-1 block text-sm font-semibold">Your review</label><textarea id="review-comment" required minLength={10} maxLength={800} rows={4} value={comment} onChange={event => setComment(event.target.value)} placeholder="What did you like or dislike about this product?" className={inputClass} /><p className="text-xs text-[#58736B]">{comment.length}/800 characters · Minimum 10 characters</p></div>
        <button type="submit" className="rounded-full bg-[#00545B] px-6 py-3 text-sm font-bold text-white disabled:opacity-50">{pending ? "Submitting…" : "Submit Review"}</button>
        <button type="button" onClick={() => setOpen(false)} className="ml-4 text-sm">Cancel</button>
      </fieldset>
    </form>}
    {!reviews.length && <p className="text-sm text-[#58736B]">No reviews yet. Be the first to share your experience.</p>}
    <div className="grid gap-4 md:grid-cols-2">{reviews.map(review => <article key={review.id} className="space-y-3 rounded-2xl border border-[#D9E8DF] bg-white p-5">
      <div className="flex justify-between gap-3"><span className="font-bold text-sm break-words">{review.userName}</span><span className="text-xs text-[#58736B]">{review.date}</span></div>
      <p aria-label={`${review.rating} out of 5 stars`} className="text-amber-500">{"★".repeat(review.rating)}<span className="text-stone-300">{"★".repeat(5 - review.rating)}</span></p>
      <p className="whitespace-pre-wrap break-words text-sm text-[#365B55]">{review.comment}</p>
      {review.verifiedPurchase && <p className="text-xs text-emerald-700">Verified Buyer</p>}
    </article>)}</div>
  </section>;
}
