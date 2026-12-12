#pragma once

#ifdef _WIN32
  #ifdef EON_BRIDGE_EXPORTS
    #define EON_BRIDGE_API __declspec(dllexport)
  #else
    #define EON_BRIDGE_API __declspec(dllimport)
  #endif
  #define EON_BRIDGE_CALL __cdecl
#else
  #define EON_BRIDGE_API
  #define EON_BRIDGE_CALL
#endif

#ifdef __cplusplus
extern "C" {
#endif

// Stable C ABI. This library reports its own version/capabilities only.
// It does not inject into, patch, or alter Fortnite or another process.
EON_BRIDGE_API const char* EON_BRIDGE_CALL EonBridge_GetVersion(void);
EON_BRIDGE_API unsigned int EON_BRIDGE_CALL EonBridge_GetCapabilities(void);
EON_BRIDGE_API int EON_BRIDGE_CALL EonBridge_Initialize(void);

#ifdef __cplusplus
}
#endif
