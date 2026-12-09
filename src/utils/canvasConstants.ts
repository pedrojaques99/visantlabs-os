/**
 * Canvas Flow Constants
 * Shared constants for the Canvas Flow component and related functionality
 */

/**
 * Node-toolbar item ids that can be dragged onto the canvas.
 *
 * SSoT: `CanvasNodeToolbar` types each item id as `DroppableNodeType`, and the
 * drop handler in `CanvasPage` maps it with a `Record<DroppableNodeType, …>`,
 * so adding a toolbar item without a drop creator (or vice versa) fails tsc.
 * Ids are toolbar ids, not always ReactFlow node types (e.g. `brandkit`
 * creates 5 mockup nodes).
 */
export const DROPPABLE_NODE_TYPES = [
  'prompt',
  'mockup',
  'director',
  'merge',
  'upscale',
  'angle',
  'studio3d',
  'shader',
  'brandBatch',
  'chat',
  'ambience',
  'luminance',
  'texture',
  'textureFilter',
  'nodeBuilder',
  'brandCore',
  'brandkit',
  'colorExtractor',
  'pdf',
  'strategy',
] as const;

export type DroppableNodeType = (typeof DROPPABLE_NODE_TYPES)[number];

/**
 * Maximum file size for image uploads (10MB)
 */
export const MAX_IMAGE_FILE_SIZE = 10 * 1024 * 1024; // 10MB in bytes

/**
 * Maximum file size for image uploads in human-readable format
 */
export const MAX_IMAGE_FILE_SIZE_MB = 10;

/**
 * File size formatting helper
 */
export const formatFileSize = (bytes: number): string => {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i];
};

/**
 * Check if a node type is valid for dropping
 */
export const isValidDroppableNodeType = (nodeType: string): nodeType is DroppableNodeType => {
  return DROPPABLE_NODE_TYPES.includes(nodeType as DroppableNodeType);
};

/**
 * Check if a file is a valid media file (image, video, or PDF)
 */
export const isValidMediaFile = (file: File): boolean => {
  const fileType = file.type.toLowerCase();
  const fileName = file.name.toLowerCase();

  // Check for image types
  if (fileType.startsWith('image/')) {
    return true;
  }

  // Check for video types
  if (fileType.startsWith('video/')) {
    return true;
  }

  // Check for PDF
  if (fileType === 'application/pdf' || fileName.endsWith('.pdf')) {
    return true;
  }

  return false;
};

/**
 * Get media type from file
 */
export const getMediaType = (file: File): 'image' | 'video' | 'pdf' | null => {
  const fileType = file.type.toLowerCase();
  const fileName = file.name.toLowerCase();

  if (fileType.startsWith('image/')) {
    return 'image';
  }

  if (fileType.startsWith('video/')) {
    return 'video';
  }

  if (fileType === 'application/pdf' || fileName.endsWith('.pdf')) {
    return 'pdf';
  }

  return null;
};
