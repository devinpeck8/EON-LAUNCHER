#include "eon_bridge.h"

namespace {
constexpr unsigned int kCapabilityDiagnostics = 1u << 0;
constexpr unsigned int kCapabilityVersionInfo = 1u << 1;
}

const char* EON_BRIDGE_CALL EonBridge_GetVersion(void) {
    return "0.1.0";
}

unsigned int EON_BRIDGE_CALL EonBridge_GetCapabilities(void) {
    return kCapabilityDiagnostics | kCapabilityVersionInfo;
}

int EON_BRIDGE_CALL EonBridge_Initialize(void) {
    // Reserved for documented, user-approved EON integration setup.
    // No process injection, credential fabrication, or game modification.
    return 0;
}
