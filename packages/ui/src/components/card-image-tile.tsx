import { useState, type ReactNode } from "react";
import { Button } from "./button";

export function CardImageTile({ name, imageUrl, children, onSelect }: {
    name: string;
    imageUrl?: string;
    children?: ReactNode;
    onSelect?: () => void;
}) {
    const [failedUrl, setFailedUrl] = useState<string>();
    const content = <>
        {imageUrl && failedUrl !== imageUrl
            ? <img src={imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailedUrl(imageUrl)} />
            : <span className="edhspace-image-placeholder">Image unavailable</span>}
        <strong>{name}</strong>
        {children}
    </>;
    return onSelect
        ? <Button className="edhspace-image-tile" onClick={onSelect}>{content}</Button>
        : <div className="edhspace-image-tile">{content}</div>;
}
