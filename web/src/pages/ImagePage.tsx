import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Badge,
  Box,
  Button,
  Checkbox,
  FileButton,
  Group,
  NumberInput,
  Select,
  Slider,
  Stack,
  Text,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { HugeiconsIcon } from '@hugeicons/react';
import { Download01Icon, Image01Icon, Upload01Icon } from '@hugeicons/core-free-icons';
import { PageHeader } from '@/components/PageHeader';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const CROP_PRESETS: [string, string, number | null][] = [
  ['free', 'Free', null],
  ['1:1', '1:1', 1],
  ['4:3', '4:3', 4 / 3],
  ['3:2', '3:2', 3 / 2],
  ['16:9', '16:9', 16 / 9],
  ['9:16', '9:16', 9 / 16],
  ['3:4', '3:4', 3 / 4],
  ['2:3', '2:3', 2 / 3],
  ['21:9', '21:9', 21 / 9],
  ['a4p', 'A4 portrait', 210 / 297],
  ['a4l', 'A4 landscape', 297 / 210],
];

const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;

function clampRect(r: Rect, img: HTMLImageElement): Rect {
  const w = Math.max(1, Math.min(r.w, img.naturalWidth));
  const h = Math.max(1, Math.min(r.h, img.naturalHeight));
  const x = Math.max(0, Math.min(r.x, img.naturalWidth - w));
  const y = Math.max(0, Math.min(r.y, img.naturalHeight - h));
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
}

function resizeCrop(
  start: Rect,
  handle: string,
  pt: { x: number; y: number },
  ratio: number | null,
  img: HTMLImageElement,
): Rect {
  const { x, y, w, h } = start;
  const right = x + w;
  const bottom = y + h;
  let nx = x;
  let ny = y;
  let nw = w;
  let nh = h;
  if (handle.includes('e')) nw = Math.max(1, pt.x - x);
  if (handle.includes('w')) {
    nx = Math.min(pt.x, right - 1);
    nw = right - nx;
  }
  if (handle.includes('s')) nh = Math.max(1, pt.y - y);
  if (handle.includes('n')) {
    ny = Math.min(pt.y, bottom - 1);
    nh = bottom - ny;
  }
  if (ratio) {
    if (handle === 'e' || handle === 'w') {
      nh = nw / ratio;
      ny = y + (h - nh) / 2;
    } else if (handle === 'n' || handle === 's') {
      nw = nh * ratio;
      nx = x + (w - nw) / 2;
    } else {
      if (nw / nh > ratio) nw = nh * ratio;
      else nh = nw / ratio;
      if (handle === 'nw') {
        nx = right - nw;
        ny = bottom - nh;
      } else if (handle === 'ne') {
        ny = bottom - nh;
      } else if (handle === 'sw') {
        nx = right - nw;
      }
    }
  }
  return clampRect({ x: nx, y: ny, w: nw, h: nh }, img);
}

export function ImagePage() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const scaleRef = useRef(1);
  const dragRef = useRef<{
    mode: 'create' | 'move' | 'resize';
    handle?: string;
    startPt: { x: number; y: number };
    startCrop: Rect | null;
  } | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [crop, setCrop] = useState<Rect | null>(null);
  const [presetKey, setPresetKey] = useState('free');
  const [ratio, setRatio] = useState<number | null>(null);
  const [targetW, setTargetW] = useState<number | string>('');
  const [targetH, setTargetH] = useState<number | string>('');
  const [aspectLock, setAspectLock] = useState(false);
  const [format, setFormat] = useState('image/png');
  const [quality, setQuality] = useState(92);
  const [boxStyle, setBoxStyle] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  const draw = useCallback(
    (curCrop: Rect | null) => {
      const c = canvasRef.current;
      const wrap = wrapRef.current;
      const img = imgRef.current;
      if (!c || !wrap) return;
      if (!img) {
        c.width = 0;
        c.height = 0;
        setBoxStyle(null);
        return;
      }
      const maxW = Math.max(200, wrap.clientWidth - 28);
      const maxH = Math.max(200, wrap.clientHeight - 28);
      const scale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight, 1);
      const dispW = Math.max(1, Math.round(img.naturalWidth * scale));
      const dispH = Math.max(1, Math.round(img.naturalHeight * scale));
      c.width = dispW;
      c.height = dispH;
      scaleRef.current = scale;
      const ctx = c.getContext('2d');
      ctx?.clearRect(0, 0, dispW, dispH);
      ctx?.drawImage(img, 0, 0, dispW, dispH);

      if (curCrop) {
        const cr = c.getBoundingClientRect();
        const wr = wrap.getBoundingClientRect();
        setBoxStyle({
          left: cr.left - wr.left + curCrop.x * scale,
          top: cr.top - wr.top + curCrop.y * scale,
          width: curCrop.w * scale,
          height: curCrop.h * scale,
        });
      } else {
        setBoxStyle(null);
      }
    },
    [],
  );

  useEffect(() => {
    draw(crop);
    const onResize = () => draw(crop);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [crop, naturalSize, draw]);

  const loadFile = (f: File) => {
    const img = new Image();
    const url = URL.createObjectURL(f);
    img.onload = () => {
      URL.revokeObjectURL(url);
      imgRef.current = img;
      setFile(f);
      setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
      setCrop(null);
      setTargetW(img.naturalWidth);
      setTargetH(img.naturalHeight);
    };
    img.src = url;
  };

  const applyPreset = (key: string, r: number | null) => {
    setPresetKey(key);
    setRatio(r);
    const img = imgRef.current;
    if (!img || !r) return;
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const w = iw / ih > r ? Math.round(ih * r) : iw;
    const h = iw / ih > r ? ih : Math.round(iw / r);
    const next = { x: Math.round((iw - w) / 2), y: Math.round((ih - h) / 2), w, h };
    setCrop(next);
    setTargetW(w);
    setTargetH(h);
  };

  const getPt = (ev: PointerEvent | React.PointerEvent) => {
    const c = canvasRef.current;
    if (!c) return { x: 0, y: 0 };
    const r = c.getBoundingClientRect();
    const s = scaleRef.current || 1;
    return { x: (ev.clientX - r.left) / s, y: (ev.clientY - r.top) / s };
  };

  useEffect(() => {
    const onMove = (ev: PointerEvent) => {
      const d = dragRef.current;
      const img = imgRef.current;
      if (!d || !img) return;
      const pt = getPt(ev);
      let next: Rect | null = null;
      if (d.mode === 'create') {
        const x = Math.min(d.startPt.x, pt.x);
        const y = Math.min(d.startPt.y, pt.y);
        let w = Math.abs(pt.x - d.startPt.x);
        let h = Math.abs(pt.y - d.startPt.y);
        if (ratio) {
          if (w / (h || 1) > ratio) w = h * ratio;
          else h = w / ratio;
        }
        next = clampRect({ x, y, w, h }, img);
      } else if (d.mode === 'move' && d.startCrop) {
        next = clampRect(
          {
            x: d.startCrop.x + (pt.x - d.startPt.x),
            y: d.startCrop.y + (pt.y - d.startPt.y),
            w: d.startCrop.w,
            h: d.startCrop.h,
          },
          img,
        );
      } else if (d.mode === 'resize' && d.startCrop && d.handle) {
        next = resizeCrop(d.startCrop, d.handle, pt, ratio, img);
      }
      if (next) {
        setCrop(next);
        setTargetW(next.w);
        setTargetH(next.h);
      }
    };
    const onUp = () => {
      if (!dragRef.current) return;
      dragRef.current = null;
      setCrop((cur) => (cur && (cur.w < 4 || cur.h < 4) ? null : cur));
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [ratio]);

  const currentRect = (): Rect => {
    if (crop) return crop;
    const img = imgRef.current;
    return { x: 0, y: 0, w: img?.naturalWidth || 1, h: img?.naturalHeight || 1 };
  };

  const handleExport = () => {
    const img = imgRef.current;
    if (!img) {
      notifications.show({ color: 'orange', message: 'Load an image first' });
      return;
    }
    const cr = currentRect();
    const w = Number(targetW) || Math.round(cr.w);
    const h = Number(targetH) || Math.round(cr.h);
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const ctx = off.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, cr.x, cr.y, cr.w, cr.h, 0, 0, w, h);
    off.toBlob(
      (blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const ext = format === 'image/jpeg' ? 'jpg' : format === 'image/webp' ? 'webp' : 'png';
        const base = (file?.name || 'image').replace(/\.[^.]+$/, '');
        a.href = url;
        a.download = `${base}-${w}x${h}.${ext}`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        notifications.show({ message: `Exported ${w}×${h} ${ext.toUpperCase()}` });
      },
      format,
      quality / 100,
    );
  };

  return (
    <Stack gap="md">
      <PageHeader
        eyebrow="Browser image studio"
        title="Image crop & convert"
        subtitle="Crop, resize, and convert PNG, JPEG, or WebP directly in your browser without uploading files."
        right={
          <Group gap="xs">
            <FileButton onChange={(f) => f && loadFile(f)} accept="image/*">
              {(props) => (
                <Button
                  {...props}
                  variant="default"
                  leftSection={<HugeiconsIcon icon={Upload01Icon} size={15} />}
                >
                  Choose image
                </Button>
              )}
            </FileButton>
            <Button
              variant="default"
              disabled={!crop}
              onClick={() => {
                setCrop(null);
                if (naturalSize) {
                  setTargetW(naturalSize.w);
                  setTargetH(naturalSize.h);
                }
              }}
            >
              Reset crop
            </Button>
            <Button
              disabled={!naturalSize}
              leftSection={<HugeiconsIcon icon={Download01Icon} size={15} />}
              onClick={handleExport}
            >
              Download
            </Button>
          </Group>
        }
      />

      {file && naturalSize && (
        <div className="au-card" style={{ padding: '10px 16px' }}>
          <Group gap="md">
            <Text size="sm" fw={700} className="mono">
              {file.name}
            </Text>
            <span className="au-status-pill brand">
              {naturalSize.w} × {naturalSize.h}
            </span>
            <Text size="xs" c="dimmed">
              {(file.size / 1024).toFixed(1)} KB
            </Text>
          </Group>
        </div>
      )}

      <Box
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) 310px',
          gap: 16,
          alignItems: 'start',
        }}
      >
        <div
          ref={wrapRef}
          className="au-card"
          style={{
            height: 520,
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f) loadFile(f);
          }}
        >
          <canvas
            ref={canvasRef}
            style={{ cursor: 'crosshair', display: naturalSize ? 'block' : 'none' }}
            onPointerDown={(e) => {
              if (!imgRef.current) return;
              const pt = getPt(e);
              const inside =
                crop &&
                pt.x >= crop.x &&
                pt.x <= crop.x + crop.w &&
                pt.y >= crop.y &&
                pt.y <= crop.y + crop.h;
              dragRef.current = {
                mode: inside ? 'move' : 'create',
                startPt: pt,
                startCrop: crop ? { ...crop } : null,
              };
            }}
          />

          {boxStyle && crop && (
            <div
              className="au-crop-box"
              style={boxStyle}
              onPointerDown={(e) => {
                if ((e.target as HTMLElement).classList.contains('au-crop-handle')) return;
                dragRef.current = { mode: 'move', startPt: getPt(e), startCrop: { ...crop } };
              }}
            >
              <div className="au-crop-thirds" />
              <div className="au-crop-size">
                {crop.w} × {crop.h}
              </div>
              {HANDLES.map((h) => (
                <div
                  key={h}
                  className={`au-crop-handle h-${h}`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    dragRef.current = {
                      mode: 'resize',
                      handle: h,
                      startPt: getPt(e),
                      startCrop: { ...crop },
                    };
                  }}
                />
              ))}
            </div>
          )}

          {!naturalSize && (
            <Stack align="center" gap="xs">
              <span className="au-icon-box">
                <HugeiconsIcon icon={Image01Icon} size={20} />
              </span>
              <Text size="sm" c="dimmed">
                Drop an image here or click Choose image
              </Text>
            </Stack>
          )}
        </div>

        <div className="au-card" style={{ padding: 18 }}>
          <Stack gap="md">
            <div>
              <Text size="xs" fw={700} tt="uppercase" c="dimmed" mb={8}>
                Crop aspect ratio
              </Text>
              <Group gap={6}>
                {CROP_PRESETS.map(([k, label, r]) => (
                  <Badge
                    key={k}
                    variant={presetKey === k ? 'filled' : 'light'}
                    color={presetKey === k ? 'aurora' : 'gray'}
                    style={{ cursor: 'pointer', textTransform: 'none' }}
                    onClick={() => applyPreset(k, r)}
                  >
                    {label}
                  </Badge>
                ))}
              </Group>
            </div>

            <div>
              <Text size="xs" fw={700} tt="uppercase" c="dimmed" mb={8}>
                Resize output
              </Text>
              <Group grow gap="xs">
                <NumberInput
                  size="xs"
                  label="Width"
                  min={1}
                  value={targetW}
                  onChange={(v) => {
                    setTargetW(v);
                    if (aspectLock && naturalSize && Number(v)) {
                      const cr = currentRect();
                      setTargetH(Math.round((Number(v) * cr.h) / cr.w));
                    }
                  }}
                />
                <NumberInput
                  size="xs"
                  label="Height"
                  min={1}
                  value={targetH}
                  onChange={(v) => {
                    setTargetH(v);
                    if (aspectLock && naturalSize && Number(v)) {
                      const cr = currentRect();
                      setTargetW(Math.round((Number(v) * cr.w) / cr.h));
                    }
                  }}
                />
              </Group>
              <Checkbox
                mt="xs"
                size="xs"
                label="Lock aspect ratio"
                checked={aspectLock}
                onChange={(e) => setAspectLock(e.currentTarget.checked)}
              />
              <Group gap={6} mt="xs">
                {[25, 50, 75, 100, 150, 200].map((p) => (
                  <Badge
                    key={p}
                    variant="light"
                    color="gray"
                    style={{ cursor: 'pointer' }}
                    onClick={() => {
                      if (!imgRef.current) return;
                      const cr = currentRect();
                      setTargetW(Math.round((cr.w * p) / 100));
                      setTargetH(Math.round((cr.h * p) / 100));
                    }}
                  >
                    {p}%
                  </Badge>
                ))}
              </Group>
            </div>

            <div>
              <Text size="xs" fw={700} tt="uppercase" c="dimmed" mb={8}>
                Export format
              </Text>
              <Select
                size="xs"
                data={[
                  { value: 'image/png', label: 'PNG' },
                  { value: 'image/jpeg', label: 'JPEG' },
                  { value: 'image/webp', label: 'WebP' },
                ]}
                value={format}
                onChange={(v) => setFormat(v || 'image/png')}
              />
              <Text size="xs" c="dimmed" mt="sm" mb={4}>
                Quality (JPEG / WebP): <strong>{quality}%</strong>
              </Text>
              <Slider min={1} max={100} value={quality} onChange={setQuality} />
            </div>
          </Stack>
        </div>
      </Box>
    </Stack>
  );
}
