"use client";

import { useMemo, useRef, useState } from "react";
import Image from "next/image";
import { ArrowDown, ArrowUp, Film, ImageIcon, Trash2, Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { MediaLibraryDialog, type MediaLibraryItem } from "@/components/admin/media/MediaLibraryDialog";
import { LocalizedFieldGrid } from "@/components/admin/marketplace/LocalizedFieldGrid";
import type { ProductPatch } from "@/components/admin/marketplace/ProductEditorForm";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { uploadMediaFile } from "@/lib/cms/client/upload-media";
import { FOLDER_ECOVASO_PRODUCTS } from "@/lib/cms/media-folder-ids";
import { getMediaAssets, getMediaFolders, saveMediaAsset } from "@/lib/cms/repositories/media-repository";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import { MAX_PRODUCT_VIDEOS } from "@/lib/cms/product-videos-validation";
import { parseVideoUrl } from "@/lib/shop/product-videos";
import type { ProductVideo } from "@/lib/shop/types";

interface Props {
  product: CmsProduct;
  onUpdate: (patch: ProductPatch) => void;
}

type Library = { kind: "video" | "poster"; index: number } | null;

export function ProductVideosCard({ product, onUpdate }: Props) {
  const t = useTranslations("admin.products.editor");
  const tProducts = useTranslations("admin.products");
  const videos = useMemo(() => product.videos ?? [], [product.videos]);
  const [link, setLink] = useState("");
  const [library, setLibrary] = useState<Library>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const full = videos.length >= MAX_PRODUCT_VIDEOS;

  const setVideos = (next: ProductVideo[]) => onUpdate({ videos: next });
  const patchVideo = (index: number, patch: Partial<ProductVideo>) =>
    setVideos(videos.map((video, i) => (i === index ? { ...video, ...patch } : video)));
  const newId = () => `video-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const addLink = () => {
    const parsed = parseVideoUrl(link);
    if (!parsed.ok) {
      toast.error(t("videoLinkInvalid"));
      return;
    }
    setVideos([...videos, { id: newId(), kind: parsed.kind, url: parsed.url }]);
    setLink("");
  };

  const move = (index: number, delta: number) => {
    const to = index + delta;
    if (to < 0 || to >= videos.length) return;
    const next = [...videos];
    [next[index], next[to]] = [next[to], next[index]];
    setVideos(next);
  };

  const uploadVideo = (file: File) => {
    void (async () => {
      try {
        const asset = await uploadMediaFile(file, { folder: FOLDER_ECOVASO_PRODUCTS });
        saveMediaAsset(asset);
        onUpdate((current) => ({
          videos: [...(current.videos ?? []), { id: newId(), kind: "file" as const, url: asset.url }].slice(
            0,
            MAX_PRODUCT_VIDEOS
          ),
        }));
        toast.success(t("videoUploaded"));
      } catch (error) {
        toast.error(error instanceof Error ? error.message : tProducts("uploadFailed"));
      }
    })();
  };

  const libraryItems = useMemo<MediaLibraryItem[]>(() => {
    if (!library) return [];
    const folders = new Map(getMediaFolders().map((f) => [f.id, f.name]));
    return getMediaAssets()
      .filter((asset) => asset.type === (library.kind === "video" ? "video" : "image"))
      .map((asset) => ({
        id: asset.id,
        name: asset.name,
        url: asset.url,
        type: asset.type,
        tags: asset.tags,
        folder: asset.folder,
        folderName: folders.get(asset.folder),
      }));
  }, [library]);

  const onLibrarySelect = (url: string) => {
    if (!library) return;
    if (library.kind === "poster") {
      patchVideo(library.index, { poster: url });
    } else {
      const parsed = parseVideoUrl(url);
      if (parsed.ok) setVideos([...videos, { id: newId(), kind: "file", url: parsed.url }]);
      else toast.error(t("videoLinkInvalid"));
    }
    setLibrary(null);
  };

  return (
    <Card>
      <CardHeader className="pb-4">
        <CardTitle>{t("videosTitle")}</CardTitle>
        <CardDescription>{t("videosHint", { max: MAX_PRODUCT_VIDEOS })}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Input
            className="min-w-[14rem] flex-1"
            value={link}
            placeholder={t("videoLinkPlaceholder")}
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addLink();
              }
            }}
          />
          <Button type="button" variant="outline" disabled={full || !link.trim()} onClick={addLink}>
            {t("videoAddLink")}
          </Button>
          <Button type="button" variant="outline" disabled={full} onClick={() => uploadRef.current?.click()}>
            <Upload className="mr-1 size-3.5" /> {tProducts("upload")}
          </Button>
          <Button type="button" variant="outline" disabled={full} onClick={() => setLibrary({ kind: "video", index: -1 })}>
            <Film className="mr-1 size-3.5" /> {tProducts("library")}
          </Button>
        </div>

        {videos.map((video, index) => (
          <div key={video.id} className="space-y-3 rounded-lg border border-border/50 bg-white/70 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium uppercase">{video.kind}</span>
              <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{video.url}</span>
              <Button type="button" size="icon" variant="outline" disabled={index === 0} onClick={() => move(index, -1)} aria-label={t("videoMoveUp")}>
                <ArrowUp className="size-4" />
              </Button>
              <Button type="button" size="icon" variant="outline" disabled={index === videos.length - 1} onClick={() => move(index, 1)} aria-label={t("videoMoveDown")}>
                <ArrowDown className="size-4" />
              </Button>
              <Button type="button" size="icon" variant="outline" onClick={() => setVideos(videos.filter((_, i) => i !== index))} aria-label={t("videoRemove")}>
                <Trash2 className="size-4" />
              </Button>
            </div>
            <LocalizedFieldGrid
              label={`${t("videoTitle")} #${index + 1}`}
              value={{ en: "", "pt-BR": "", es: "", "zh-CN": "", ...video.title }}
              onChange={(locale, next) => patchVideo(index, { title: { ...video.title, [locale]: next } })}
            />
            <div className="flex flex-wrap items-center gap-2">
              {video.poster ? (
                <div className="relative h-14 w-24 overflow-hidden rounded border">
                  <Image src={video.poster} alt="" fill unoptimized className="object-cover" />
                </div>
              ) : null}
              <Button type="button" size="sm" variant="outline" onClick={() => setLibrary({ kind: "poster", index })}>
                <ImageIcon className="mr-1 size-3.5" /> {video.poster ? t("videoPosterChange") : t("videoPosterSelect")}
              </Button>
              {video.poster ? (
                <Button type="button" size="sm" variant="ghost" onClick={() => patchVideo(index, { poster: undefined })}>
                  {t("videoPosterRemove")}
                </Button>
              ) : null}
            </div>
          </div>
        ))}

        <input
          ref={uploadRef}
          type="file"
          accept="video/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) uploadVideo(file);
            e.target.value = "";
          }}
        />
        {library ? (
          <MediaLibraryDialog
            items={libraryItems}
            onClose={() => setLibrary(null)}
            onSelect={onLibrarySelect}
            defaultFolderId={FOLDER_ECOVASO_PRODUCTS}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}
