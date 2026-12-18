import type { CapacitorConfig } from '@capacitor/cli';

const liveServerUrl = process.env.CAPACITOR_SERVER_URL?.trim();

const config: CapacitorConfig = {
  appId: 'com.taskflowpro.app',
  appName: 'TaskFlow Pro',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    ...(liveServerUrl
      ? {
          url: liveServerUrl,
          cleartext: liveServerUrl.startsWith('http://'),
        }
      : {}),
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_taskflow',
      iconColor: '#4f46e5',
    },
    SplashScreen: {
      launchAutoHide: false,
      launchShowDuration: 450,
      launchFadeOutDuration: 320,
      backgroundColor: '#f8fafc',
      showSpinner: false,
      androidScaleType: 'CENTER_CROP',
    },
    StatusBar: {
      overlaysWebView: false,
      style: 'DARK',
      backgroundColor: '#4f46e5',
    },
    SocialLogin: {
      providers: {
        google: true,
        facebook: false,
        apple: false,
        twitter: false,
      },
    },
  },
};

export default config;
