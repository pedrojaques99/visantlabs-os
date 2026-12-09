import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { canvasApi, type CanvasProject } from '../services/canvasApi';
import { SkeletonLoader } from '../components/ui/SkeletonLoader';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '../components/ui/breadcrumb';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useTranslation } from '@/hooks/useTranslation';

export const CanvasSharedPage: React.FC = () => {
  const { t } = useTranslation();
  const { shareId } = useParams<{ shareId: string }>();
  const navigate = useNavigate();
  const [project, setProject] = useState<CanvasProject | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (shareId) {
      loadSharedProject(shareId);
    } else {
      // No share id in the URL: nothing will load, show "not found" instead of a spinner forever.
      setIsLoading(false);
    }
  }, [shareId]);

  const loadSharedProject = async (shareId: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await canvasApi.getSharedProject(shareId);
      setProject(data);

      // Redirect to canvas page with project ID
      if (data._id) {
        navigate(`/canvas/${data._id}`, { replace: true });
      }
    } catch (error: any) {
      console.error('[CanvasShared] Error loading shared project:', error);
      setError(error.message || t('canvas.shared.failed_to_load_shared_project'));
      toast.error(t('canvas.shared.failed_to_load_shared_project'));
    } finally {
      setIsLoading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background text-foreground pt-14 relative">
        <div className="fixed inset-0 z-0"></div>
        <div className="max-w-7xl mx-auto px-4 md:px-6 py-8 relative z-10">
          <div className="flex items-center justify-center min-h-[60vh]">
            <SkeletonLoader height="2rem" className="w-64" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="min-h-screen bg-background text-foreground pt-14 relative">
        <div className="fixed inset-0 z-0"></div>
        <div className="max-w-7xl mx-auto px-4 md:px-6 py-8 relative z-10">
          <div className="mb-6">
            <Breadcrumb>
              <BreadcrumbList>
                <BreadcrumbItem>
                  <BreadcrumbLink asChild>
                    <Link to="/">{t('canvas.shared.home')}</Link>
                  </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  <BreadcrumbLink asChild>
                    <Link to="/canvas">{t('canvas.title')}</Link>
                  </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  <BreadcrumbPage>{t('canvas.shared.shared_canvas')}</BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
          </div>
          <div className="flex flex-col items-center justify-center min-h-[60vh] text-center">
            <h2 className="text-2xl font-semibold text-foreground mb-4">
              {t('canvas.shared.project_not_found')}
            </h2>
            <p className="text-muted-foreground mb-6">
              {error || t('canvas.shared.not_found_description')}
            </p>
            <Button
              variant="ghost"
              onClick={() => navigate('/')}
              className="px-4 py-2 bg-brand-cyan/90 hover:bg-brand-cyan text-black font-medium rounded-md transition-colors"
            >
              {t('canvas.shared.go_home')}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
