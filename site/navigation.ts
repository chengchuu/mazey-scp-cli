interface CollapseInstance {
  hide(): void;
  toggle(): void;
}

interface CollapseConstructor {
  getOrCreateInstance(element: Element, options: { toggle: boolean }): CollapseInstance;
}

export function initializeNavigation(
  Collapse: CollapseConstructor,
  documentRef: Document = document
): void {
  documentRef.querySelectorAll<HTMLElement>("[data-site-navbar]").forEach((navbar) => {
    if (navbar.dataset.navigationReady === "true") return;

    const toggle = navbar.querySelector<HTMLButtonElement>("[data-nav-toggle]");
    const navigation = navbar.querySelector<HTMLElement>("[data-mobile-nav]");
    if (!toggle || !navigation) return;

    navbar.dataset.navigationReady = "true";
    documentRef.documentElement.dataset.navEnhanced = "true";
    navigation.classList.add("collapse");
    const collapse = Collapse.getOrCreateInstance(navigation, {
      toggle: false
    });
    const isExpanded = () => toggle.getAttribute("aria-expanded") === "true";
    const closeMenu = () => {
      if (!isExpanded()) return;
      // Bootstrap ignores hide() while the opening transition is running.
      if (navigation.classList.contains("collapsing")) {
        navigation.addEventListener("shown.bs.collapse", closeMenu, { once: true });
      } else {
        collapse.hide();
      }
    };

    toggle.addEventListener("click", () =>
      isExpanded() ? closeMenu() : collapse.toggle()
    );
    navigation.addEventListener("show.bs.collapse", () => {
      toggle.setAttribute("aria-expanded", "true");
    });
    navigation.addEventListener("hide.bs.collapse", () => {
      toggle.setAttribute("aria-expanded", "false");
    });
    const closeOutside = (event: Event) => {
      if (event.target instanceof Node && !navbar.contains(event.target)) closeMenu();
    };
    documentRef.addEventListener("focusin", closeOutside);
    documentRef.addEventListener("click", closeOutside);
    navigation.addEventListener("click", (event) => {
      const target = event.target;
      if (target instanceof Element && target.closest("a")) closeMenu();
    });
    documentRef.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !isExpanded()) return;
      toggle.focus();
      closeMenu();
    });
  });
}
