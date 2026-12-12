cmake_minimum_required(VERSION 3.20)
project(EONAuthBridge VERSION 0.1.0 LANGUAGES CXX)

add_library(EONAuthBridge SHARED src/eon_bridge.cpp)
target_compile_features(EONAuthBridge PRIVATE cxx_std_17)
target_include_directories(EONAuthBridge PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}/include")
target_compile_definitions(EONAuthBridge PRIVATE EON_BRIDGE_EXPORTS)
set_target_properties(EONAuthBridge PROPERTIES
  OUTPUT_NAME "EONAuthBridge"
  RUNTIME_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}/out"
  LIBRARY_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}/out"
  ARCHIVE_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}/lib"
)
if(MSVC)
  target_compile_options(EONAuthBridge PRIVATE /W4 /permissive-)
endif()
