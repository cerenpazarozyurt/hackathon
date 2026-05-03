import 'react';

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'model-viewer': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
        src?: string;
        alt?: string;
        poster?: string;
        ar?: boolean;
        /** iOS Safari Quick Look – ideal: Reality Converter ile üretilen USDZ */
        'ios-src'?: string;
        'camera-controls'?: boolean;
        /** space-separated */
        'ar-modes'?: string;
        'ar-placement'?: string;
        'ar-scale'?: string;
        scale?: string;
        'touch-action'?: string;
        'shadow-intensity'?: number | string;
        exposure?: number | string;
        'interaction-prompt'?: string;
        'tone-mapping'?: string;
        'environment-image'?: string;
        loading?: string;
      } & Record<string, unknown>;
    }
  }
}

declare module '@google/model-viewer';
