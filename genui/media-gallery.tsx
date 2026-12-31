import { AppsIcon, ImageIcon, ViewColumn2Icon } from "@earendil-works/pi-roam/v1/web";
import { Button, ImageViewer, type ImageViewerItem } from "@earendil-works/elanor-react";
import { useLayoutEffect, useRef, useState } from "react";
import type { GalleryEntry } from "./media-answer.tsx";
import type { DisplayIntent } from "./media-display.ts";
import { GallerySlide, MediaView, PicturePreview, type PictureRequest, type GalleryPicture } from "./media-view.tsx";
import styles from "./media.module.css";

export function MediaGallery({ slots, intent }: { slots: readonly GalleryEntry[]; intent?: DisplayIntent }) {
	const [active, setActive] = useState(0);
	const [layout, setLayout] = useState<"carousel" | "grid">();
	const [wide, setWide] = useState(false);
	const [visited, setVisited] = useState<ReadonlySet<number>>(() => new Set());
	const gallery = useRef<HTMLDivElement>(null);
	const grid = useRef<HTMLDivElement>(null);
	const navigation = useRef<HTMLDivElement>(null);
	const carouselButton = useRef<HTMLButtonElement>(null);
	const [viewer] = useState(() => ImageViewer.createHandle<ImageViewerItem>());
	const [preview, setPreview] = useState<{
		request: PictureRequest;
		item: GalleryPicture | "loading" | "failed";
	}>();
	const returnFocus = useRef(false);
	const mixed = slots.some(({ spec }) => spec.kind === "video");
	const pair = !mixed && slots.length === 2;
	const canCompare = pair && wide;
	const mode = !intent ? "captions" : layout === "carousel" ? layout : canCompare ? "compare" : layout ?? "carousel";
	const overviewLabel = canCompare ? "Compare" : "Grid";
	const browsing = !!intent && mode === "carousel";

	useLayoutEffect(() => {
		const root = gallery.current;
		if (!root || !pair) return;
		const measure = () => {
			const rem = parseFloat(getComputedStyle(root.ownerDocument.documentElement).fontSize);
			const next = root.getBoundingClientRect().width >= 28 * rem;
			if (next === wide) return;
			const focused = root.ownerDocument.activeElement;
			if (next && !layout && navigation.current?.contains(focused)) {
				carouselButton.current?.focus({ preventScroll: true });
			}
			setWide(next);
		};
		measure();
		if (typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver(measure);
		observer.observe(root);
		return () => observer.disconnect();
	}, [pair, wide, layout]);

	useLayoutEffect(() => {
		if (!intent) {
			setPreview(undefined);
			if (visited.size) setVisited(new Set());
		} else if (mode !== "carousel") {
			if (visited.size !== slots.length) setVisited(new Set(slots.map((_, index) => index)));
		} else if (!visited.has(active)) {
			setVisited(new Set([...visited, active]));
		}
	}, [active, intent, mode, slots, visited]);

	useLayoutEffect(() => {
		const viewport = grid.current;
		if (!viewport || !browsing) return;
		const direction = getComputedStyle(viewport).direction === "rtl" ? -1 : 1;
		viewport.scrollLeft = direction * active * viewport.clientWidth;
	}, [active, browsing]);

	function expand(index: number) {
		if (index < 0 || index >= slots.length) return;
		const request: PictureRequest = {
			deliver: item => setPreview(current => current?.request === request ? { request, item } : current),
			release: () => setPreview(current => current?.request === request ? undefined : current),
		};
		setActive(index);
		setPreview({ item: "loading", request });
	}
	useLayoutEffect(() => {
		if (preview) { returnFocus.current = true; return; }
		if (!returnFocus.current) return;
		returnFocus.current = false;
		const item = grid.current?.children[active];
		const button = item?.querySelector<HTMLButtonElement>("button:not(:disabled)");
		button?.focus({ preventScroll: true });
		if (!button || document.activeElement !== button) carouselButton.current?.focus({ preventScroll: true });
	}, [active, preview]);

	function move(step: number) {
		const next = active + step;
		if (next < 0 || next >= slots.length) return;
		if (grid.current?.contains(document.activeElement)) {
			const control = carouselButton.current ?? navigation.current?.querySelector("button");
			control?.focus({ preventScroll: true });
		}
		setActive(next);
	}

	return <div ref={gallery} className={styles.gallery} data-media-gallery={mode} data-mixed={mixed || undefined}
		role="group" aria-label={mixed ? "Media gallery" : "Image gallery"}>
		{intent && <div className={styles.galleryBar}>
		{!mixed && <div className={styles.galleryControls}>
			<Button ref={carouselButton} type="button" hierarchy="tertiary" aria-pressed={mode === "carousel"}
				aria-label="Carousel" title="Carousel" onClick={() => setLayout("carousel")}><ImageIcon /></Button>
			<Button type="button" hierarchy="tertiary" aria-pressed={mode !== "carousel"}
				aria-label={overviewLabel} title={overviewLabel} onClick={() => setLayout(canCompare ? undefined : "grid")}>
				{canCompare ? <ViewColumn2Icon /> : <AppsIcon />}
			</Button>
		</div>}
		{browsing && <div ref={navigation} className={styles.galleryControls} onKeyDown={event => {
			if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing) return;
			const step = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
			if (!step) return;
			event.preventDefault();
			event.stopPropagation();
			move(step);
		}}>
			<Button type="button" hierarchy="tertiary" aria-label={mixed ? "Previous slide" : "Previous image"} aria-disabled={active === 0}
				onClick={() => move(-1)}>‹</Button>
			<span role="status">{active + 1} of {slots.length}</span>
			<Button type="button" hierarchy="tertiary" aria-label={mixed ? "Next slide" : "Next image"} aria-disabled={active === slots.length - 1}
				onClick={() => move(1)}>›</Button>
		</div>}
		</div>}
		<div ref={grid} className={styles.galleryGrid} onScrollEnd={event => {
			const viewport = event.currentTarget;
			if (!browsing || preview || !viewport.clientWidth) return;
			const index = Math.round(Math.abs(viewport.scrollLeft) / viewport.clientWidth);
			if (index !== active) move(index - active);
		}}>
			{slots.map(({ slot, spec }, index) => {
				const shown = mode !== "carousel" || index === active;
				return <div key={slot.block} className={styles.galleryItem} inert={!shown}
					onFocusCapture={() => setActive(index)} onClickCapture={() => setActive(index)}>
					<GallerySlide.Provider value={{ active: index === active, expand: mixed ? undefined : () => expand(index),
						request: index === active ? preview?.request : undefined }}>
						<MediaView spec={spec} snippet={slot.snippet} intent={shown || visited.has(index) ? intent : undefined} />
					</GallerySlide.Provider>
				</div>;
			})}
		</div>
		{preview && intent && <PicturePreview handle={viewer}
			gallery={{ index: active, count: slots.length, item: preview.item, step: expand, close: () => setPreview(undefined) }} />}
	</div>;
}
