cmake_minimum_required(VERSION 3.20)
project(fmcwsim VERSION 1.0.0 LANGUAGES CXX)
include(CTest)
option(FMCWSIM_OPENMP "Parallel per-ray evaluation when OpenMP is available" ON)
option(FMCWSIM_SYSTEM_GTEST "Use an installed GoogleTest instead of FetchContent" OFF)
set(CMAKE_CXX_EXTENSIONS OFF)

find_package(Eigen3 3.4 REQUIRED NO_MODULE)
add_library(fmcwsim STATIC
    src/geometry.cpp src/trajectory.cpp src/pose_track.cpp src/scan_pattern.cpp
    src/imu_simulator.cpp src/simulator.cpp src/measurement.cpp src/optics.cpp)
add_library(fmcwsim::fmcwsim ALIAS fmcwsim)
target_compile_features(fmcwsim PUBLIC cxx_std_17)
target_include_directories(fmcwsim PUBLIC ${CMAKE_CURRENT_SOURCE_DIR}/include)
target_link_libraries(fmcwsim PUBLIC Eigen3::Eigen)
if(CMAKE_CXX_COMPILER_ID MATCHES "GNU|Clang")
    target_compile_options(fmcwsim PRIVATE -Wall -Wextra -Wpedantic -ffp-contract=off
        $<$<CONFIG:Release>:-O3>)
endif()
if(FMCWSIM_OPENMP)
    find_package(OpenMP QUIET COMPONENTS CXX)
    if(OpenMP_CXX_FOUND)
        target_link_libraries(fmcwsim PUBLIC OpenMP::OpenMP_CXX)
    endif()
endif()

add_executable(main_smoke cli/main_smoke.cpp)
target_link_libraries(main_smoke PRIVATE fmcwsim::fmcwsim)

foreach(tool IN ITEMS dataset parity optics site_parity imu_parity)
    add_executable(fmcw_${tool} cli/${tool}.cpp)
    target_link_libraries(fmcw_${tool} PRIVATE fmcwsim::fmcwsim)
endforeach()
install(TARGETS fmcwsim main_smoke fmcw_dataset fmcw_parity fmcw_optics fmcw_site_parity fmcw_imu_parity
        RUNTIME DESTINATION bin ARCHIVE DESTINATION lib)
install(DIRECTORY include/ DESTINATION include)

if(BUILD_TESTING)
    if(FMCWSIM_SYSTEM_GTEST)
        find_package(GTest 1.12 REQUIRED)
    else()
        include(FetchContent)
        if(POLICY CMP0135)
            cmake_policy(SET CMP0135 NEW)
        endif()
        set(INSTALL_GTEST OFF CACHE BOOL "" FORCE)
        set(BUILD_GMOCK OFF CACHE BOOL "" FORCE)
        set(gtest_force_shared_crt ON CACHE BOOL "" FORCE)
        FetchContent_Declare(googletest
            URL https://codeload.github.com/google/googletest/tar.gz/refs/tags/v1.15.2
            URL_HASH SHA256=7b42b4d6ed48810c5362c265a17faebe90dc2373c885e5216439d37927f02926)
        FetchContent_MakeAvailable(googletest)
    endif()
    include(GoogleTest)
    add_executable(p1_verification tests/test_p1_verification.cpp tests/test_trajectory.cpp tests/test_pose_track.cpp
        tests/test_invariants.cpp tests/test_measurement.cpp tests/test_emission.cpp tests/test_optics.cpp)
    target_link_libraries(p1_verification PRIVATE fmcwsim::fmcwsim GTest::gtest_main)
    gtest_discover_tests(p1_verification)
endif()
