cmake_minimum_required(VERSION 3.20)
project(fmcw_profile LANGUAGES CXX)
set(CMAKE_CXX_EXTENSIONS OFF)
set(BUILD_TESTING OFF CACHE BOOL "Standalone timing build" FORCE)
set(core "${CMAKE_CURRENT_SOURCE_DIR}/../../cpp_core")
add_subdirectory("${core}" native)
find_package(Python3 3.9 REQUIRED COMPONENTS Interpreter)
find_package(OpenMP REQUIRED COMPONENTS CXX)
add_custom_command(OUTPUT probe.cpp
    COMMAND "${Python3_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/probe.py"
            "${core}/cli/dataset.cpp" "${CMAKE_CURRENT_BINARY_DIR}/probe.cpp"
    DEPENDS probe.py "${core}/cli/dataset.cpp"
    VERBATIM)
add_executable(fmcw_profile probe.cpp)
target_include_directories(fmcw_profile PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}")
target_link_libraries(fmcw_profile PRIVATE fmcwsim OpenMP::OpenMP_CXX)
if(WIN32)
    target_link_libraries(fmcw_profile PRIVATE psapi)
endif()
add_dependencies(fmcw_profile fmcw_dataset)
