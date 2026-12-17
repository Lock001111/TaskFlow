/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-7b16fee0'], (function (workbox) { 'use strict';

  importScripts("/sw-push.js");
  self.addEventListener('message', event => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
      self.skipWaiting();
    }
  });

  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "sw-push.js",
    "revision": "e2405cf03fe0324fbd64d08d498a8b15"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "c65333cefb15d581750513a4388b7d44"
  }, {
    "url": "pwa-512x512.png",
    "revision": "8a59c564163b03941368cc1bb2692511"
  }, {
    "url": "pwa-192x192.png",
    "revision": "1472fa1be7042b797aa0c9993e5e5aff"
  }, {
    "url": "index.html",
    "revision": "f1abe6feaeaec7ae910f9be250c76ac7"
  }, {
    "url": "icon.svg",
    "revision": "692fdbf275e131055c68a0558e88e06b"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "bbb6fea14d6cf6fc52a8e8e41b069096"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/web-xXOQTp40.js",
    "revision": null
  }, {
    "url": "assets/web-uOQkmlIe.js",
    "revision": null
  }, {
    "url": "assets/web-CfND6Hy8.js",
    "revision": null
  }, {
    "url": "assets/web-CJTYkBII.js",
    "revision": null
  }, {
    "url": "assets/web-1cgHr2sC.js",
    "revision": null
  }, {
    "url": "assets/rolldown-runtime-C_36Fl_j.js",
    "revision": null
  }, {
    "url": "assets/purify.es-BQJV6A36.js",
    "revision": null
  }, {
    "url": "assets/pdf-BHBbWzX3.js",
    "revision": null
  }, {
    "url": "assets/index.es-BDJmbXEk.js",
    "revision": null
  }, {
    "url": "assets/index-D6wRwgWN.css",
    "revision": null
  }, {
    "url": "assets/index-Cifnd95-.js",
    "revision": null
  }, {
    "url": "assets/html2canvas-NuVdCEVr.js",
    "revision": null
  }, {
    "url": "assets/firebase-BK9BEPda.js",
    "revision": null
  }, {
    "url": "assets/excel-CA13Xy_8.js",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "bbb6fea14d6cf6fc52a8e8e41b069096"
  }, {
    "url": "icon.svg",
    "revision": "692fdbf275e131055c68a0558e88e06b"
  }, {
    "url": "pwa-192x192.png",
    "revision": "1472fa1be7042b797aa0c9993e5e5aff"
  }, {
    "url": "pwa-512x512.png",
    "revision": "8a59c564163b03941368cc1bb2692511"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "c65333cefb15d581750513a4388b7d44"
  }, {
    "url": "manifest.webmanifest",
    "revision": "030d12a3bba0316fcbb0dab36b3551d0"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html")));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
