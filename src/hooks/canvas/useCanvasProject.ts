import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { Node, Edge } from '@xyflow/react';
import type { FlowNodeData } from '@/types/reactFlow';
import { cleanEdgeHandles } from '@/utils/canvas/canvasNodeUtils';
import { canvasContentSignature } from '@/utils/canvas/contentSignature';
import { canvasApi, type CanvasViewport } from '@/services/canvasApi';
import { brandGuidelineApi } from '@/services/brandGuidelineApi';
import { processNodesForR2Upload } from '@/utils/canvas/processNodesForR2';
import { collectR2UrlsForDeletion } from './utils/r2UploadHelpers';
import { toast } from 'sonner';
import { useCanvasEditingState } from './useCanvasEditingState';
import { useCanvasHeader } from '@/components/canvas/CanvasHeaderContext';
import { saveCanvasToLocalStorage } from '@/utils/canvas/canvasLocalStorage';
import { flushAllPendingUploads } from './utils/r2UploadUtils';
import { isLocalDevelopment } from '@/utils/env';
import { translate } from '@/utils/localeUtils';

const STORAGE_KEY = 'canvas-flow-state';

/**
 * Handle ids that were renamed in node components. Edges saved with the old id
 * point at a handle that no longer exists and ReactFlow silently drops them
 * ("Couldn't create edge for target handle id …"). Keyed by target node type.
 */
const RENAMED_TARGET_HANDLES: Record<string, Record<string, string>> = {
  // The context menu used to auto-connect into VideoNode via 'input-image';
  // VideoNode's first image input is 'input-1'.
  video: { 'input-image': 'input-1' },
};

let hasLoggedHandleRemap = false;

/**
 * Target handle ids of node types whose inputs never depend on a mode/model
 * (`null` = the single unnamed handle). Edges into any other handle of these
 * types can't be drawn by React Flow and are dropped on load. Types whose
 * handles change with mode (prompt, video, chat…) are NOT listed: their edges
 * are kept even if the current mode hides the handle.
 */
const FIXED_TARGET_HANDLES: Record<string, ReadonlySet<string | null>> = {
  merge: new Set(['input-1', 'input-2', 'input-3']),
  output: new Set([null]),
  image: new Set([null]),
  upscale: new Set([null]),
  shader: new Set([null]),
};

let hasLoggedDroppedEdges = false;

/** False when the edge points at a handle its (fixed-handle) target type doesn't have. */
const hasValidFixedTargetHandle = (
  edge: Edge,
  nodeTypeById: Map<string, string | undefined>
): boolean => {
  const targetType = nodeTypeById.get(edge.target);
  const allowed = targetType ? FIXED_TARGET_HANDLES[targetType] : undefined;
  if (!allowed) return true;
  return allowed.has(edge.targetHandle ?? null);
};

const remapRenamedHandles = (edge: Edge, nodeTypeById: Map<string, string | undefined>): Edge => {
  const targetType = nodeTypeById.get(edge.target);
  const renamed =
    targetType && edge.targetHandle ? RENAMED_TARGET_HANDLES[targetType]?.[edge.targetHandle] : null;
  if (!renamed) return edge;
  if (!hasLoggedHandleRemap) {
    hasLoggedHandleRemap = true;
    console.info(
      `[useCanvasProject] Remapped legacy edge handle '${edge.targetHandle}' → '${renamed}' on ${targetType} node`
    );
  }
  return { ...edge, targetHandle: renamed };
};

// Size threshold for marking a node as oversized (in bytes of base64 data)
const OVERSIZED_THRESHOLD = 200 * 1024; // 200KB per node - large enough to cause issues when saving

export const useCanvasProject = (
  isAuthenticated: boolean | null,
  nodes: Node<FlowNodeData>[],
  edges: Edge[],
  setNodes: (
    nodes: Node<FlowNodeData>[] | ((prev: Node<FlowNodeData>[]) => Node<FlowNodeData>[])
  ) => void,
  setEdges: (edges: Edge[] | ((prev: Edge[]) => Edge[])) => void,
  drawings?: any[],
  setDrawings?: (drawings: any[] | ((prev: any[]) => any[])) => void,
  /** R2 URLs still referenced by undo history — never deleted as orphans. */
  getProtectedR2Urls?: () => Set<string>,
  /** Current React Flow viewport, sent with every save. */
  getViewport?: () => CanvasViewport | null
) => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [isLoadingProject, setIsLoadingProject] = useState(false);
  const [projectName, setProjectName] = useState<string>('Untitled');
  const [showMigrationModal, setShowMigrationModal] = useState(false);
  const [hasCheckedMigration, setHasCheckedMigration] = useState(false);
  const [shareId, setShareId] = useState<string | null>(null);
  const [isCollaborative, setIsCollaborative] = useState(false);
  const [canEdit, setCanEdit] = useState<string[]>([]);
  const [canView, setCanView] = useState<string[]>([]);
  const [linkedGuidelineId, setLinkedGuidelineId] = useState<string | null>(null);
  // Viewport saved with the project; CanvasFlow restores it instead of fitView.
  const [initialViewport, setInitialViewport] = useState<CanvasViewport | null>(null);
  // Real save status for the header: dirty → saving → saved | error.
  const [saveStatus, setSaveStatus] = useState<'idle' | 'dirty' | 'saving' | 'saved' | 'error'>(
    'idle'
  );
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const getViewportRef = useRef(getViewport);
  getViewportRef.current = getViewport;
  const readViewport = (): CanvasViewport | null => {
    try {
      const v = getViewportRef.current?.();
      if (!v || !Number.isFinite(v.x) || !Number.isFinite(v.y) || !(v.zoom > 0)) return null;
      return { x: v.x, y: v.y, zoom: v.zoom };
    } catch {
      return null;
    }
  };
  const markSaved = () => {
    setSaveStatus('saved');
    setLastSavedAt(new Date());
    setSaveError(null);
  };
  const markSaveError = (message: string) => {
    setSaveStatus('error');
    setSaveError(message);
  };
  const hasLoadedProject = useRef(false);
  const currentProjectIdRef = useRef<string | undefined>(undefined);
  // Id of the project whose data is in state. Null while a load is in flight:
  // saving then would write the previous project's nodes into this one.
  const [loadedProjectId, setLoadedProjectId] = useState<string | null>(null);
  const loadedProjectIdRef = useRef<string | null>(null);
  // Bumped on every project switch; a load response with an older token is stale.
  const loadSeqRef = useRef(0);
  const saveTimeoutRef = useRef<number | null>(null);
  const isSavingRef = useRef(false);
  // Edit arrived while a save was in flight: run another save when it ends.
  const pendingSaveRef = useRef(false);
  const inFlightSaveRef = useRef<Promise<void> | null>(null);
  const [saveNonce, setSaveNonce] = useState(0);
  // Content signature of the last loaded/saved state. Autosave runs only when
  // the current content differs (selection, measuring, handler re-injection don't count).
  const lastSavedSignatureRef = useRef<string | null>(null);
  // Latest values for saveNow(), which may be called from stale closures.
  const latestRef = useRef({ nodes, edges, projectName, drawings, linkedGuidelineId });
  latestRef.current = { nodes, edges, projectName, drawings, linkedGuidelineId };

  const beginSave = () => {
    isSavingRef.current = true;
    setSaveStatus('saving');
    let release: () => void = () => {};
    inFlightSaveRef.current = new Promise<void>((resolve) => {
      release = resolve;
    });
    return () => {
      isSavingRef.current = false;
      inFlightSaveRef.current = null;
      release();
      if (pendingSaveRef.current) {
        pendingSaveRef.current = false;
        // Re-run the debounced save effect with the latest state.
        setSaveNonce((n) => n + 1);
      }
    };
  };

  /**
   * Orphan R2 cleanup, run only AFTER a successful save. A URL is deleted
   * when it was saved before, is gone from the saved nodes, and no undo
   * history entry references it. History-referenced URLs stay tracked so a
   * later save deletes them once history lets go.
   */
  const commitSavedR2Urls = (savedNodes: Node<FlowNodeData>[]) => {
    const currentR2Urls = new Set<string>();
    savedNodes.forEach((node) => {
      const isLiked =
        (node.data as any)?.isLiked === true || (node.data as any)?.mockup?.isLiked === true;
      collectR2UrlsForDeletion(node, isLiked).forEach((url) => currentR2Urls.add(url));
    });
    let protectedUrls = new Set<string>();
    try {
      protectedUrls = getProtectedR2Urls?.() ?? new Set<string>();
    } catch {
      // If history can't be read, delete nothing this round.
      return;
    }
    const nextTracked = new Set(currentR2Urls);
    const orphanedUrls: string[] = [];
    savedR2UrlsRef.current.forEach((url) => {
      if (currentR2Urls.has(url)) return;
      if (protectedUrls.has(url)) nextTracked.add(url);
      else orphanedUrls.push(url);
    });
    savedR2UrlsRef.current = nextTracked;
    if (orphanedUrls.length > 0) {
      Promise.allSettled(orphanedUrls.map((url) => canvasApi.deleteImageFromR2(url))).catch(
        () => {}
      );
    }
  };
  // Tracks all R2 URLs present at last save/load — used to detect orphaned files
  const savedR2UrlsRef = useRef<Set<string>>(new Set());
  const localStorageSaveTimeoutRef = useRef<number | null>(null);
  // Track if we've shown the oversized warning toast this session
  const hasShownOversizedWarningRef = useRef(false);

  // Detect editing state to optimize save behavior
  const { isEditing } = useCanvasEditingState({ nodes, edges });

  const { setLinkedGuideline } = useCanvasHeader();

  // Check for migration from localStorage if no ID
  useEffect(() => {
    if (!id && !hasCheckedMigration && isAuthenticated === true) {
      setHasCheckedMigration(true);
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const state = JSON.parse(saved);
          if (state.nodes && Array.isArray(state.nodes) && state.nodes.length > 0) {
            setShowMigrationModal(true);
          } else {
            navigate('/canvas');
          }
        } else {
          navigate('/canvas');
        }
      } catch (error) {
        console.error('Failed to check migration state:', error);
        navigate('/canvas');
      }
    } else if (!id && isAuthenticated === false) {
      navigate('/canvas');
    }
  }, [id, isAuthenticated, navigate, hasCheckedMigration]);

  // Handle migration modal
  const handleMigrationSave = async () => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const state = JSON.parse(saved);
        const newProject = await canvasApi.save(
          'Untitled',
          (state.nodes || []) as Node<FlowNodeData>[],
          (state.edges || []) as Edge[],
          undefined,
          state.drawings
        );
        localStorage.removeItem(STORAGE_KEY);
        navigate(`/canvas/${newProject._id}`, { replace: true });
      }
    } catch (error) {
      console.error('Failed to migrate project:', error);
      toast.error(translate('canvas.saveProjectFailed'), {
        id: 'migrate-project-error',
        duration: 5000,
      });
    }
  };

  const handleMigrationDiscard = () => {
    localStorage.removeItem(STORAGE_KEY);
    setShowMigrationModal(false);
    navigate('/canvas');
  };

  // Load project from backend when ID is available
  useEffect(() => {
    if (!id || !isAuthenticated) {
      setIsLoadingProject(false);
      return;
    }

    // Project switch (A → B): drop A's canvas, invalidate A's in-flight load,
    // and block autosave until B is loaded.
    if (currentProjectIdRef.current !== id) {
      const isSwitch = currentProjectIdRef.current !== undefined;
      hasLoadedProject.current = false;
      currentProjectIdRef.current = id;
      loadSeqRef.current += 1;
      loadedProjectIdRef.current = null;
      setLoadedProjectId(null);
      savedR2UrlsRef.current = new Set();
      lastSavedSignatureRef.current = null;
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
        saveTimeoutRef.current = null;
      }
      if (isSwitch) {
        setNodes([]);
        setEdges([]);
        setDrawings?.([]);
      }
    }

    // Prevent duplicate calls
    if (hasLoadedProject.current) return;

    // Mark as loading immediately to prevent duplicate calls
    hasLoadedProject.current = true;

    const loadToken = loadSeqRef.current;
    const isStale = () => loadSeqRef.current !== loadToken;

    const loadProject = async () => {
      setIsLoadingProject(true);

      // Add timeout to prevent infinite loading
      const timeoutId = setTimeout(() => {
        if (isStale()) return;
        console.error('Project load timeout after 30 seconds');
        hasLoadedProject.current = false;
        setIsLoadingProject(false);
        toast.error(translate('canvas.loadProjectTimeout'), {
          id: `load-project-timeout-${id}`,
          duration: 5000,
        });
        navigate('/canvas');
      }, 30000); // 30 second timeout

      try {
        const project = await canvasApi.getById(id);
        clearTimeout(timeoutId);
        // User already switched to another project: ignore this response.
        if (isStale()) return;

        setProjectName(project.name || 'Untitled');
        setShareId(project.shareId || null);
        setIsCollaborative(project.isCollaborative || false);
        setCanEdit(Array.isArray(project.canEdit) ? project.canEdit : []);
        setCanView(Array.isArray(project.canView) ? project.canView : []);
        setLinkedGuidelineId(project.linkedGuidelineId || null);
        setInitialViewport(project.viewport ?? null);
        setSaveStatus('idle');
        setSaveError(null);
        let loadedNodesForSignature: unknown[] = [];
        let loadedEdgesForSignature: unknown[] = [];
        let loadedDrawingsForSignature: unknown[] = [];

        // Load drawings if available (with color migration for legacy 'brand-cyan' strings)
        if (setDrawings && project.drawings !== undefined && project.drawings !== null) {
          if (Array.isArray(project.drawings)) {
            const migratedDrawings = project.drawings.map((d: any) => {
              const fixColor = (c: string | undefined) =>
                c && !c.startsWith('#') && !c.startsWith('rgb') && !c.startsWith('var(')
                  ? '#00d9ff'
                  : c;
              return {
                ...d,
                color: fixColor(d.color) ?? d.color,
                textColor: fixColor(d.textColor),
                shapeColor: fixColor(d.shapeColor),
                shapeStrokeColor: fixColor(d.shapeStrokeColor),
              };
            });
            setDrawings(migratedDrawings);
            loadedDrawingsForSignature = migratedDrawings;
          } else {
            setDrawings([]);
          }
        } else if (setDrawings) {
          setDrawings([]);
        }

        if (project.nodes && Array.isArray(project.nodes)) {
          // Validate and fix node positions
          const validatedNodes = (project.nodes as Node<FlowNodeData>[]).map((node) => {
            if (!node.position || isNaN(node.position.x) || isNaN(node.position.y)) {
              return {
                ...node,
                position: { x: 0, y: 0 },
              };
            }
            return node;
          });
          setNodes(validatedNodes);
          loadedNodesForSignature = validatedNodes;

          // Snapshot R2 URLs present at load time for orphan cleanup on save
          const loadedR2Urls = new Set<string>();
          validatedNodes.forEach((node) => {
            const isLiked =
              (node.data as any)?.isLiked === true || (node.data as any)?.mockup?.isLiked === true;
            collectR2UrlsForDeletion(node, isLiked).forEach((url) => loadedR2Urls.add(url));
          });
          savedR2UrlsRef.current = loadedR2Urls;

          // Validate and clean edges after nodes are set
          if (project.edges && Array.isArray(project.edges)) {
            const nodeIds = new Set(validatedNodes.map((n) => n.id));
            const nodeTypeById = new Map(validatedNodes.map((n) => [n.id, n.type]));
            const validatedEdges = (project.edges as Edge[])
              .filter((edge) => {
                // Filter out edges with invalid source or target
                if (!edge.source || !edge.target) return false;
                if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) return false;
                return true;
              })
              .map((edge) => remapRenamedHandles(cleanEdgeHandles(edge), nodeTypeById))
              .filter((edge) => {
                if (hasValidFixedTargetHandle(edge, nodeTypeById)) return true;
                if (!hasLoggedDroppedEdges) {
                  hasLoggedDroppedEdges = true;
                  console.info(
                    `[useCanvasProject] Dropped edge into missing handle '${edge.targetHandle}' on ${nodeTypeById.get(edge.target)} node (logged once)`
                  );
                }
                return false;
              });
            setEdges(validatedEdges);
            loadedEdgesForSignature = validatedEdges;

          }

          // Upload base64 images to R2 in background after project loads
          // This prevents loss of large images (especially 4K) on page reload
          if (id) {
            // Check if R2 is configured and if there are any base64 images
            const hasBase64Images = validatedNodes.some((node) => {
              const nodeData = node.data as any;
              return (
                (nodeData.type === 'upscale' && nodeData.resultImageBase64) ||
                (nodeData.type === 'merge' && nodeData.resultImageBase64) ||
                (nodeData.type === 'edit' && nodeData.resultImageBase64) ||
                (nodeData.type === 'mockup' && nodeData.resultImageBase64) ||
                (nodeData.type === 'prompt' && nodeData.resultImageBase64) ||
                (nodeData.type === 'output' && nodeData.resultImageBase64) ||
                (nodeData.type === 'image' && nodeData.mockup?.imageBase64)
              );
            });

            if (hasBase64Images) {
              // Upload in background without blocking UI
              canvasApi.checkR2Status().then((r2Status) => {
                if (r2Status.configured) {
                  processNodesForR2Upload(validatedNodes, id, () => {})
                    .then((result) => {
                      if (result.uploadedCount > 0) {
                        // Update nodes with R2 URLs (only update nodes that were actually modified)
                        setNodes((currentNodes) => {
                          // Create a map of processed nodes by ID for quick lookup
                          const processedMap = new Map(
                            result.processedNodes.map((node) => [node.id, node])
                          );
                          // Project switched meanwhile: these nodes are not ours.
                          if (isStale()) return currentNodes;
                          // Update only nodes that were processed and have R2 URLs
                          return currentNodes.map((node) => {
                            const processedNode = processedMap.get(node.id);
                            if (processedNode) {
                              const nodeData = node.data as any;
                              const processedData = processedNode.data as any;
                              // Only update if R2 URL was added (base64 was removed)
                              if (
                                (processedData.resultImageUrl && !nodeData.resultImageUrl) ||
                                (processedData.mockup?.imageUrl && !nodeData.mockup?.imageUrl)
                              ) {
                                return processedNode;
                              }
                            }
                            return node;
                          });
                        });
                      }
                    })
                    .catch((error) => {
                      console.warn('[useCanvasProject] Failed to upload some images to R2:', error);
                      // Silently fail - base64 will remain as fallback
                    });
                }
              });
            }
          }
        } else if (project.edges && Array.isArray(project.edges)) {
          // If no nodes, still validate edges but they'll be filtered out if source/target don't exist
          const validatedEdges = (project.edges as Edge[]).map((edge) => cleanEdgeHandles(edge));
          setEdges(validatedEdges);
          loadedEdgesForSignature = validatedEdges;
        }

        // Baseline: what the server already has. Only a real edit differs from it.
        lastSavedSignatureRef.current = canvasContentSignature({
          nodes: loadedNodesForSignature,
          edges: loadedEdgesForSignature,
          projectName: project.name || 'Untitled',
          drawings: loadedDrawingsForSignature,
          linkedGuidelineId: project.linkedGuidelineId || null,
        });

        // Data for `id` is now in state: autosave and history seeding may start.
        loadedProjectIdRef.current = id;
        setLoadedProjectId(id);
      } catch (error: any) {
        clearTimeout(timeoutId);
        if (isStale()) return;

        if (isLocalDevelopment()) {
          console.error('[useCanvasProject] ❌ Failed to load project:', {
            projectId: id,
            error: error?.message || error,
            status: error?.status,
            stack: error?.stack,
            timestamp: new Date().toISOString(),
          });
        }

        console.error('Failed to load project:', error);
        // Reset flag on error so it can retry if needed
        hasLoadedProject.current = false;
        // Use unique ID to prevent duplicate toasts
        const errorMessage =
          error?.status === 404
            ? translate('canvas.projectNotFound')
            : error?.message || translate('canvas.failedToLoadProject');
        toast.error(errorMessage, {
          id: `load-project-error-${id}`,
          duration: 5000,
        });
        navigate('/canvas');
      } finally {
        if (!isStale()) setIsLoadingProject(false);
      }
    };

    loadProject();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isAuthenticated, setNodes, setEdges, navigate]);

  // Save to localStorage during active editing (fast, non-blocking)
  useEffect(() => {
    if (!id || !isAuthenticated || loadedProjectIdRef.current !== id) return;
    if (nodes.length === 0 && edges.length === 0) return;

    // Clear previous timeout
    if (localStorageSaveTimeoutRef.current) {
      clearTimeout(localStorageSaveTimeoutRef.current);
    }

    // Save to localStorage with short debounce during editing
    localStorageSaveTimeoutRef.current = window.setTimeout(() => {
      saveCanvasToLocalStorage(id, nodes, edges, projectName, drawings);
    }, 500); // 500ms debounce for localStorage (very fast)

    return () => {
      if (localStorageSaveTimeoutRef.current) {
        clearTimeout(localStorageSaveTimeoutRef.current);
      }
    };
  }, [id, isAuthenticated, nodes, edges, projectName, drawings, isEditing]);

  // Load brand guideline when linkedGuidelineId changes
  useEffect(() => {
    if (!linkedGuidelineId) {
      setLinkedGuideline(null);
      return;
    }

    brandGuidelineApi
      .getById(linkedGuidelineId)
      .then((guideline) => setLinkedGuideline(guideline))
      .catch((err) => {
        console.warn('[useCanvasProject] Failed to load linked guideline:', err);
        setLinkedGuideline(null);
      });
  }, [linkedGuidelineId, setLinkedGuideline]);

  // Save flow state to backend (debounced, longer delay during editing)
  useEffect(() => {
    if (!id || !isAuthenticated) return;
    // Block until THIS project is loaded (also covers the A → B switch window).
    if (loadedProjectIdRef.current !== id) return;

    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }

    // Nothing the server doesn't already have (selection, measuring, opening
    // the project, an edit undone before the debounce): no PUT.
    const signature = canvasContentSignature({
      nodes,
      edges,
      projectName,
      drawings,
      linkedGuidelineId,
    });
    if (signature === lastSavedSignatureRef.current) {
      setSaveStatus((prev) => (prev === 'dirty' ? 'saved' : prev));
      return;
    }

    setSaveStatus((prev) => (prev === 'saving' ? prev : 'dirty'));

    // Use longer debounce during active editing to avoid blocking WebGL rendering
    const debounceDelay = isEditing ? 10000 : 2000; // 10s during editing, 2s otherwise

    saveTimeoutRef.current = window.setTimeout(async () => {
      // A save is in flight: don't drop this edit, queue another save.
      if (isSavingRef.current) {
        pendingSaveRef.current = true;
        return;
      }
      if (loadedProjectIdRef.current !== id) return;
      const endSave = beginSave();
      // Project switched while this save runs: never write into the new state.
      const isCurrent = () => currentProjectIdRef.current === id;

      // Flush all pending R2 uploads before saving to database
      // This ensures all shader results are uploaded when user stops editing
      if (!isEditing) {
        try {
          await flushAllPendingUploads();
        } catch (error) {
          console.warn('Failed to flush pending uploads:', error);
          // Continue with save even if flush fails
        }
      }
      try {

        // Clean edges before saving: remove null or "null" string from sourceHandle/targetHandle
        const cleanedEdges = edges.map((edge) => cleanEdgeHandles(edge));

        // During active editing, skip R2 processing to avoid blocking WebGL
        // Only process nodes for R2 when user stops editing
        if (isEditing) {
          // Just save current state (with base64) - R2 processing will happen when editing stops
          await canvasApi.save(
            projectName,
            nodes,
            cleanedEdges,
            id,
            drawings,
            linkedGuidelineId,
            readViewport()
          );
          if (isCurrent()) {
            lastSavedSignatureRef.current = signature;
            markSaved();
          }
          // Also update localStorage
          saveCanvasToLocalStorage(id, nodes, edges, projectName, drawings);
          return;
        }

        // Check R2 status and process nodes proactively if needed
        let nodesToSave = nodes;
        let r2Status = { configured: false };

        try {
          r2Status = await canvasApi.checkR2Status();
        } catch (r2Error) {
          console.warn('Failed to check R2 status, continuing without R2 processing:', r2Error);
          // Continue without R2 processing if check fails
        }

        const WARNING_SIZE = 15 * 1024 * 1024; // 10MB warning threshold
        const MAX_SIZE = 15 * 1024 * 1024; // 15MB max (MongoDB limit is 16MB)
        const VERCEL_LIMIT = 50 * 1024 * 1024; // 50MB Vercel Pro serverless function limit

        // Estimate initial payload size
        let payloadEstimate = {
          name: projectName || 'Untitled',
          nodes: nodesToSave,
          edges: cleanedEdges,
        };
        let estimatedSize = JSON.stringify(payloadEstimate).length;

        // If payload exceeds Vercel limit, process nodes immediately (even if below MongoDB limit)
        if (estimatedSize > VERCEL_LIMIT && r2Status.configured && id) {
          const progressToastId = `r2-upload-progress-${id}`;

          try {
            toast.loading(translate('canvas.optimizingImagesForSize'), {
              id: progressToastId,
              duration: Infinity,
            });

            const result = await processNodesForR2Upload(nodes, id, (current, total) => {
              if (total > 0) {
                toast.loading(
                  translate('canvas.optimizingImagesProgress', undefined, { current, total }),
                  {
                    id: progressToastId,
                    duration: Infinity,
                  }
                );
              }
            });

            nodesToSave = result.processedNodes;

            if (result.uploadedCount > 0 && isCurrent()) {
              setNodes(nodesToSave);
            }

            payloadEstimate = {
              name: projectName || 'Untitled',
              nodes: nodesToSave,
              edges: cleanedEdges,
            };
            estimatedSize = JSON.stringify(payloadEstimate).length;

            toast.dismiss(progressToastId);

            if (result.uploadedCount > 0 && result.failedCount === 0) {
              toast.success(
                translate('canvas.imagesOptimized', undefined, { count: result.uploadedCount }),
                { duration: 3000 }
              );
            } else if (result.failedCount > 0) {
              toast.warning(
                translate('canvas.imagesOptimizeFailed', undefined, { count: result.failedCount }),
                { duration: 4000 }
              );
            }
          } catch (processError: any) {
            console.error('Error processing nodes for R2:', processError);
            toast.dismiss(progressToastId);
            toast.warning(translate('canvas.imagesOptimizeError'), {
              duration: 4000,
            });
            nodesToSave = nodes;
          }
        }

        // If payload is large and R2 is configured, process nodes proactively
        if (
          estimatedSize > WARNING_SIZE &&
          r2Status.configured &&
          id &&
          estimatedSize <= VERCEL_LIMIT
        ) {
          const progressToastId = `r2-upload-progress-${id}`;

          try {
            // Show initial loading toast
            toast.loading(translate('canvas.optimizingImagesToSave'), {
              id: progressToastId,
              duration: Infinity,
            });

            // Process nodes with progress callback
            const result = await processNodesForR2Upload(nodes, id, (current, total) => {
              if (total > 0) {
                toast.loading(
                  translate('canvas.optimizingImagesProgress', undefined, { current, total }),
                  {
                    id: progressToastId,
                    duration: Infinity,
                  }
                );
              }
            });

            nodesToSave = result.processedNodes;

            // Update nodes in state if uploads were successful
            if (result.uploadedCount > 0 && isCurrent()) {
              setNodes(nodesToSave);
            }

            // Recalculate payload size after processing
            payloadEstimate = {
              name: projectName || 'Untitled',
              nodes: nodesToSave,
              edges: cleanedEdges,
            };
            estimatedSize = JSON.stringify(payloadEstimate).length;

            // Dismiss progress toast
            toast.dismiss(progressToastId);

            // Show success/warning messages
            if (result.uploadedCount > 0 && result.failedCount === 0) {
              toast.success(
                translate('canvas.imagesOptimized', undefined, { count: result.uploadedCount }),
                { duration: 3000 }
              );
            } else if (result.uploadedCount > 0 && result.failedCount > 0) {
              toast.warning(
                translate('canvas.imagesOptimizedPartial', undefined, {
                  ok: result.uploadedCount,
                  failed: result.failedCount,
                }),
                { duration: 4000 }
              );
            } else if (result.failedCount > 0) {
              toast.warning(
                translate('canvas.imagesOptimizeFailedSaving', undefined, {
                  count: result.failedCount,
                }),
                { duration: 4000 }
              );
            }
          } catch (processError: any) {
            console.error('Error processing nodes for R2:', processError);
            toast.dismiss(progressToastId);

            // Show error but continue with original nodes (fallback)
            toast.warning(translate('canvas.imagesOptimizeErrorSaving'), { duration: 4000 });
            // Continue with original nodes if processing fails
            nodesToSave = nodes;
          }
        }

        // Check final payload size and show user-friendly warning if needed
        const sizeMB = (estimatedSize / 1024 / 1024).toFixed(2);

        // Always check and mark oversized nodes (regardless of total project size)
        const oversizedWarningMessage = translate('canvas.nodeOversizedWarning');
        setNodes((currentNodes) => {
          if (!isCurrent()) return currentNodes;
          let hasChanges = false;
          const updatedNodes = currentNodes.map((node) => {
            const nodeData = node.data as any;
            let nodeSize = 0;

            // Helper to calculate base64 string size (only count if it's actually base64, not URL)
            const addSizeIfBase64 = (value: any) => {
              if (!value || typeof value !== 'string') return;
              // Check if it's base64:
              // 1. Starts with data: (data URL)
              // 2. Is a long string that doesn't start with http/https (likely base64)
              // 3. Contains base64-like characters (A-Z, a-z, 0-9, +, /, =)
              const isDataUrl = value.startsWith('data:');
              const isUrl = value.startsWith('http://') || value.startsWith('https://');
              const looksLikeBase64 =
                value.length > 100 && !isUrl && /^[A-Za-z0-9+/=]+$/.test(value.replace(/\s/g, ''));

              if (isDataUrl || looksLikeBase64) {
                nodeSize += value.length;
              }
            };

            // Calculate size of this node's content - check all possible image fields
            addSizeIfBase64(nodeData.resultImageBase64);
            addSizeIfBase64(nodeData.imageBase64);
            addSizeIfBase64(nodeData.connectedImage);
            addSizeIfBase64(nodeData.connectedLogo);
            addSizeIfBase64(nodeData.connectedIdentity);
            addSizeIfBase64(nodeData.connectedImage1);
            addSizeIfBase64(nodeData.connectedImage2);
            addSizeIfBase64(nodeData.connectedImage3);
            addSizeIfBase64(nodeData.connectedImage4);
            addSizeIfBase64(nodeData.logoBase64);
            addSizeIfBase64(nodeData.logoImage);
            addSizeIfBase64(nodeData.pdfBase64);
            addSizeIfBase64(nodeData.identityPdfBase64);
            addSizeIfBase64(nodeData.identityImageBase64);
            addSizeIfBase64(nodeData.mockup?.imageBase64);

            // Check connectedImages array
            if (Array.isArray(nodeData.connectedImages)) {
              nodeData.connectedImages.forEach((img: any) => addSizeIfBase64(img));
            }

            // Mark as oversized if above threshold
            const isOversized = nodeSize > OVERSIZED_THRESHOLD;
            const currentWarning = nodeData.oversizedWarning;

            if (isOversized && !currentWarning) {
              hasChanges = true;
              return {
                ...node,
                data: {
                  ...nodeData,
                  oversizedWarning: oversizedWarningMessage,
                },
              };
            } else if (!isOversized && currentWarning) {
              // Clear warning if no longer oversized
              hasChanges = true;
              return {
                ...node,
                data: {
                  ...nodeData,
                  oversizedWarning: undefined,
                },
              };
            }

            return node;
          });

          return hasChanges ? updatedNodes : currentNodes;
        });

        if (estimatedSize > VERCEL_LIMIT) {
          // Vercel limit exceeded - this will cause 413 error
          // Only show toast once per session (never reset)
          if (!hasShownOversizedWarningRef.current) {
            hasShownOversizedWarningRef.current = true;
            const warningMessage = !r2Status.configured
              ? translate('canvas.projectTooLargeNoR2', undefined, { size: sizeMB })
              : translate('canvas.projectTooLargeOnce', undefined, { size: sizeMB });
            toast.error(warningMessage, {
              id: `payload-too-large-warning-global`,
              duration: 8000,
            });
          }
          // Still try to save - the API will handle the error and return a better message
        } else if (estimatedSize > MAX_SIZE) {
          // MongoDB limit exceeded - show toast only once per session (never reset)
          if (!hasShownOversizedWarningRef.current) {
            hasShownOversizedWarningRef.current = true;
            toast.error(translate('canvas.projectTooLargeDb', undefined, { size: sizeMB }), {
              id: `payload-too-large-warning-global`,
              duration: 8000,
            });
          }
        } else if (estimatedSize > WARNING_SIZE) {
          console.warn(`Payload size (${sizeMB}MB) is large, approaching limit`);
        } else {
          // Clear oversized warnings if project is now within limits
          setNodes((currentNodes) => {
            if (!isCurrent()) return currentNodes;
            let hasChanges = false;
            const updatedNodes = currentNodes.map((node) => {
              const nodeData = node.data as any;
              if (nodeData.oversizedWarning) {
                hasChanges = true;
                return {
                  ...node,
                  data: {
                    ...nodeData,
                    oversizedWarning: undefined,
                  },
                };
              }
              return node;
            });
            return hasChanges ? updatedNodes : currentNodes;
          });
          // Don't reset warning flag - keep it true so toast only shows once per session
        }

        await canvasApi.save(
          projectName,
          nodesToSave,
          cleanedEdges,
          id,
          drawings,
          linkedGuidelineId,
          readViewport()
        );

        // Only now (save succeeded) is it safe to delete orphaned R2 files.
        if (isCurrent()) {
          commitSavedR2Urls(nodesToSave);
          lastSavedSignatureRef.current =
            nodesToSave === nodes
              ? signature
              : canvasContentSignature({
                  nodes: nodesToSave,
                  edges,
                  projectName,
                  drawings,
                  linkedGuidelineId,
                });
          markSaved();
        }

        // Also save to localStorage (will clean base64 automatically)
        saveCanvasToLocalStorage(id, nodesToSave, cleanedEdges, projectName, drawings);
      } catch (error: any) {
        console.error('Failed to save project:', error);

        // Show user-friendly error message
        let errorMessage = translate('canvas.saveProjectFailed');
        if (error?.message) {
          errorMessage = error.message;
        } else if (error?.status === 413 || error?.status === 400) {
          // 413 is Payload Too Large, 400 might also indicate size issues
          if (
            error?.message?.toLowerCase().includes('payload') ||
            error?.message?.toLowerCase().includes('request entity too large') ||
            error?.status === 413
          ) {
            errorMessage = translate('canvas.saveProjectTooLarge');
          } else {
            errorMessage = translate('canvas.saveProjectCheckSize');
          }
        } else if (error?.status === 401) {
          errorMessage = translate('canvas.sessionExpired');
        } else if (error?.status === 500) {
          errorMessage = translate('canvas.serverError');
        }

        if (isCurrent()) markSaveError(errorMessage);
        toast.error(errorMessage, {
          id: `save-project-error-${id}`,
          duration: 6000,
        });
      } finally {
        endSave();
      }
    }, debounceDelay); // Dynamic debounce: 10s during editing, 2s otherwise

    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    id,
    isAuthenticated,
    nodes,
    edges,
    projectName,
    drawings,
    linkedGuidelineId,
    isEditing,
    loadedProjectId,
    saveNonce,
  ]);

  /**
   * Immediate save (bypasses debounce). Resolves `true` only when the canvas
   * was actually written; `false` when skipped (project not loaded yet, or
   * another save kept running). Throws when the save request fails.
   * Reads the latest state from a ref, so stale callers still save fresh data.
   */
  const saveNow = useCallback(async (): Promise<boolean> => {
    if (!id || !isAuthenticated || loadedProjectIdRef.current !== id) return false;

    // Clear any pending debounced save
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }

    // A save is in flight: wait for it, then save again with the latest state.
    if (isSavingRef.current) {
      await inFlightSaveRef.current;
      if (isSavingRef.current || loadedProjectIdRef.current !== id) {
        pendingSaveRef.current = true;
        return false;
      }
    }

    const endSave = beginSave();
    const isCurrent = () => currentProjectIdRef.current === id;
    const {
      nodes: latestNodes,
      edges: latestEdges,
      projectName: latestName,
      drawings: latestDrawings,
      linkedGuidelineId: latestGuidelineId,
    } = latestRef.current;

    try {
      // Clean edges before saving
      const cleanedEdges = latestEdges.map((edge) => cleanEdgeHandles(edge));

      // Check R2 and process nodes if needed (same logic as debounced save)
      let nodesToSave = latestNodes;
      let r2Status = { configured: false };

      try {
        r2Status = await canvasApi.checkR2Status();
      } catch (r2Error) {
        console.warn('Failed to check R2 status, continuing without R2 processing:', r2Error);
        // Continue without R2 processing if check fails
      }

      const WARNING_SIZE = 10 * 1024 * 1024;
      const VERCEL_LIMIT = 50 * 1024 * 1024; // 50MB Vercel Pro

      const estimatedSize = JSON.stringify({
        name: latestName || 'Untitled',
        nodes: nodesToSave,
        edges: cleanedEdges,
      }).length;

      // Process nodes if payload exceeds limits
      if (
        (estimatedSize > VERCEL_LIMIT || estimatedSize > WARNING_SIZE) &&
        r2Status.configured &&
        id
      ) {
        try {
          const result = await processNodesForR2Upload(latestNodes, id, () => {});
          nodesToSave = result.processedNodes;
          if (result.uploadedCount > 0 && isCurrent()) {
            setNodes(nodesToSave);
          }
        } catch (processError) {
          console.error('Error processing nodes for R2 in immediate save:', processError);
          // Continue with original nodes
        }
      }

      await canvasApi.save(
        latestName,
        nodesToSave,
        cleanedEdges,
        id,
        latestDrawings,
        latestGuidelineId,
        readViewport()
      );

      // Only now (save succeeded) is it safe to delete orphaned R2 files.
      if (isCurrent()) {
        commitSavedR2Urls(nodesToSave);
        lastSavedSignatureRef.current = canvasContentSignature({
          nodes: nodesToSave,
          edges: latestEdges,
          projectName: latestName,
          drawings: latestDrawings,
          linkedGuidelineId: latestGuidelineId,
        });
        markSaved();
      }
      return true;
    } catch (error: any) {
      console.error('Failed to save project immediately:', error);

      let errorMessage = translate('canvas.saveProjectFailed');
      if (error?.message) {
        errorMessage = error.message;
      }

      if (isCurrent()) markSaveError(errorMessage);
      toast.error(errorMessage, {
        id: `save-project-error-${id}`,
        duration: 5000,
      });
      throw error; // Re-throw so caller can handle it
    } finally {
      endSave();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isAuthenticated, setNodes]);

  /**
   * Viewport-only persistence (pan/zoom without edits). Debounced PUT that
   * sends just `{ viewport }`, so it never rewrites nodes.
   */
  const viewportSaveTimeoutRef = useRef<number | null>(null);
  const persistViewport = useCallback(
    (viewport: CanvasViewport) => {
      if (!id || !isAuthenticated || loadedProjectIdRef.current !== id) return;
      if (viewportSaveTimeoutRef.current) clearTimeout(viewportSaveTimeoutRef.current);
      viewportSaveTimeoutRef.current = window.setTimeout(() => {
        if (loadedProjectIdRef.current !== id) return;
        canvasApi.saveViewport(id, viewport).catch(() => {
          // Non-critical: the next full save carries the viewport too.
        });
      }, 1500);
    },
    [id, isAuthenticated]
  );
  useEffect(
    () => () => {
      if (viewportSaveTimeoutRef.current) clearTimeout(viewportSaveTimeoutRef.current);
    },
    [id]
  );

  // Legacy signature (Promise<void>) for existing callers.
  const saveImmediately = useCallback(async () => {
    await saveNow();
  }, [saveNow]);

  return {
    isLoadingProject,
    projectName,
    setProjectName,
    showMigrationModal,
    handleMigrationSave,
    handleMigrationDiscard,
    projectId: id || undefined,
    saveImmediately,
    saveNow,
    loadedProjectId,
    initialViewport,
    persistViewport,
    saveStatus,
    lastSavedAt,
    saveError,
    shareId,
    isCollaborative,
    canEdit,
    canView,
    linkedGuidelineId,
    setShareId,
    setIsCollaborative,
    setCanEdit,
    setCanView,
    setLinkedGuidelineId,
  };
};
