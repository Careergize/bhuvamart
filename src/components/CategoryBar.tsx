import { useNavigate, useLocation } from "react-router-dom";
import { useCatalogue } from "../commerce/useCatalogue";
import { useCart } from "../context/useCart";
import { Compass } from "lucide-react";

export function CategoryBar() {
  const { navigation } = useCatalogue();
  const { selectedCategory, setSelectedCategory, setSearchQuery } = useCart();
  const navigate = useNavigate();
  const location = useLocation();

  const scrollToCatalog = () => {
    setTimeout(() => {
      const el =
        document.getElementById("flash-sale-section") ||
        document.getElementById("catalog-section");
      if (el) {
        el.scrollIntoView({ behavior: "smooth" });
      }
    }, 100);
  };

  const handleCategoryClick = (categoryName: string) => {
    setSelectedCategory(categoryName);
    setSearchQuery("");
    if (location.pathname !== "/") {
      navigate("/");
    }
    scrollToCatalog();
  };

  return (
    <div className="hidden md:block relative border-b border-[#D9E8DF] bg-white/70 backdrop-blur-xs">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 sm:px-6">
        {/* Horizontal Navigation List */}
        <nav className="no-scrollbar flex w-full items-center gap-1.5 overflow-x-auto py-2">
          {/* "All" button */}
          <button
            onClick={() => handleCategoryClick("All")}
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold tracking-wide transition-all ${
              selectedCategory === "All"
                ? "bg-[#00545B] text-white shadow-xs"
                : "text-[#365B55] hover:text-[#102F32] hover:bg-[#F0F8F2]"
            }`}
          >
            <Compass
              size={13}
              className={selectedCategory === "All" ? "text-white" : "text-[#58736B]"}
            />
            <span>All Categories</span>
          </button>

          {/* Category Items */}
          {navigation.map((cat) => {
            const isSelected = selectedCategory === cat.name;

            return (
              <button
                key={cat.name}
                onClick={() => handleCategoryClick(cat.name)}
                className={`flex shrink-0 items-center rounded-full px-3.5 py-1.5 text-xs font-medium transition-all ${
                  isSelected
                    ? "bg-[#00545B] text-white font-bold shadow-xs"
                    : "text-[#365B55] hover:text-[#102F32] hover:bg-[#F0F8F2]"
                }`}
              >
                <span>{cat.name}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

export default CategoryBar;
