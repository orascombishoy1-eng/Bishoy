export type UiLang = 'ar' | 'en';

export type CropTool =
  | 'rect'
  | 'freeform'
  | 'polygon'
  | 'circle'
  | 'ellipse'
  | 'aspect'
  | 'fixed'
  | 'select'
  | 'pan';

export type CropShape = 'rect' | 'freeform' | 'polygon' | 'circle' | 'ellipse';

export type ExportFormat = 'png' | 'tiff' | 'jpeg' | 'webp';

export type ViewMode = 'single' | 'continuous';

export type PageRotation = 0 | 90 | 180 | 270;

export interface PdfPoint {
  x: number;
  y: number;
}

export interface PdfRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type ResizeHandle =
  | 'move'
  | 'n'
  | 's'
  | 'e'
  | 'w'
  | 'ne'
  | 'nw'
  | 'se'
  | 'sw';

export interface CropRegion {
  id: string;
  pageNumber: number; // 1-indexed
  indexOnPage: number;
  name: string;
  shape: CropShape;
  rect: PdfRect; // Canonical PDF points (72 DPI, unrotated page space)
  points?: PdfPoint[]; // Normalized or PDF points for polygon / freeform
  aspectRatioLocked?: number | null; // width / height if locked
  dpi: number;
  format: ExportFormat;
  jpegQuality: number; // 0.1 - 1.0
  transparentBackground: boolean;
  outputWidthPx: number;
  outputHeightPx: number;
  estimatedBytes: number;
  actualBytes?: number;
  thumbnailDataUrl?: string;
  status: 'ready' | 'processing' | 'edited' | 'exported' | 'error';
  createdAt: number;
  updatedAt: number;
  notes?: string;
}

export interface CropTemplate {
  id: string;
  name: string;
  shape: CropShape;
  rect: PdfRect;
  aspectRatio?: number | null;
  dpi: number;
}

export interface CropSettings {
  defaultDpi: number;
  defaultFormat: ExportFormat;
  defaultJpegQuality: number;
  defaultTransparentBg: boolean;
  showGuides: boolean;
  showCenterCrosshair: boolean;
  showLiveDimensions: boolean;
  snapToPageEdges: boolean;
  autoNumberPrefix: string;
  namingPattern: 'sequential' | 'page_crop';
  lockAspectRatio: boolean;
  aspectRatioPreset: string; // e.g. '1:1', '4:3', '16:9', '3:2', '2:3', 'custom'
  customAspectW: number;
  customAspectH: number;
  fixedWidthPx: number;
  fixedHeightPx: number;
}

export interface ShortcutConfig {
  openFile: string;
  saveProject: string;
  undo: string;
  redo: string;
  deleteCrop: string;
  escape: string;
  confirmCrop: string;
  zoomIn: string;
  zoomOut: string;
}

export interface ProjectMeta {
  id: string;
  fileName: string;
  fileSize: number;
  pageCount: number;
  fileFingerprint: string;
  sourceType: 'local' | 'drive' | 'sample';
  driveFileId?: string;
  updatedAt: number;
  cropCount: number;
}

export interface PersistedProject {
  meta: ProjectMeta;
  crops: CropRegion[];
  settings: CropSettings;
  viewerState: {
    currentPage: number;
    zoom: number;
    viewMode: ViewMode;
    rotations: Record<number, PageRotation>;
    activeTool: CropTool;
  };
  driveDestination?: {
    folderId: string;
    pathNames: { id: string; name: string }[];
  };
}

export interface DriveBreadcrumb {
  id: string;
  name: string;
}

export interface DriveItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  parents?: string[];
  driveId?: string;
  isFolder: boolean;
  shared?: boolean;
  webViewLink?: string;
  iconLink?: string;
}

export interface SharedDrive {
  id: string;
  name: string;
}

export interface ExportFileStatus {
  cropId: string;
  fileName: string;
  status: 'pending' | 'processing' | 'uploading' | 'success' | 'failed';
  progress: number;
  error?: string;
  driveFileId?: string;
  bytes?: number;
}
