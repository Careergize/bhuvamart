export interface StorefrontMedia {
  heading: string;
  description: string;
  image: string;
  mobileImage: string;
  buttonLabel: string;
  destination: string;
  order: number;
  active?: boolean;
}
export const sectionTypes = {
  featured: "Featured products", category: "Selected category", new: "New arrivals",
  bestsellers: "Bestsellers", banner: "Promotional banner", imageText: "Image and text",
};
export interface StorefrontSection extends StorefrontMedia {
  type: keyof typeof sectionTypes;
  categoryId: string;
  productIds: string[];
}
export interface StorefrontContent {
  announcementText: string;
  announcementActive?: boolean;
  announcementUrl: string;
  tagline: string;
  footer: string;
  banners: StorefrontMedia[];
  sections: StorefrontSection[];
  social: { label: string; url: string }[];
}
export const blankStorefront: StorefrontContent = {
  announcementText: "", announcementActive: false, announcementUrl: "", tagline: "", footer: "",
  banners: [], sections: [], social: [],
};
