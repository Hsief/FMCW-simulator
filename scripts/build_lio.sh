#!/bin/bash
# Build unmodified FMCW-LIO and only the official Livox message types it
# requires at compile time. No device SDK or driver is needed for Aeva.
set -eo pipefail
source /opt/ros/noetic/setup.bash
mkdir -p /ws/src/livox_ros_driver
cd /ws/src/livox_ros_driver
cp -r /livox/livox_ros_driver/msg .
cat >package.xml <<'XML'
<package format="2">
  <name>livox_ros_driver</name><version>0.0.0</version>
  <description>Build the pinned upstream message definitions only</description>
  <maintainer email="build@example.org">CI</maintainer>
  <license>MIT</license>
  <buildtool_depend>catkin</buildtool_depend>
  <build_depend>message_generation</build_depend>
  <depend>std_msgs</depend><exec_depend>message_runtime</exec_depend>
</package>
XML
cat >CMakeLists.txt <<'CMAKE'
cmake_minimum_required(VERSION 3.0.2)
project(livox_ros_driver)
find_package(catkin REQUIRED COMPONENTS std_msgs message_generation)
add_message_files(FILES CustomPoint.msg CustomMsg.msg)
generate_messages(DEPENDENCIES std_msgs)
catkin_package(CATKIN_DEPENDS message_runtime std_msgs)
CMAKE
cd /ws
catkin_make -j2
source /ws/devel/setup.bash
mkdir -p /odometry/src
cp -r /upstream /odometry/src/FMCW-LIO
cd /odometry
catkin_make -j2 -DCMAKE_BUILD_TYPE=Release -DBUILD_FREE_INIT=OFF
source /odometry/devel/setup.bash
run_arm() {
  bash /code/scripts/replay_lio.sh /odometry/src/FMCW-LIO "$1/$2" "$2"
}
if (( $# == 0 )); then
  for arm in true false; do run_arm /runs "$arm"; done
else
  for seed in "$@"; do
    # Each replay gets a separate ROS master, namespace on disk and pose file.
    run_arm "/runs/$seed" true & on=$!
    run_arm "/runs/$seed" false & off=$!
    failed=0
    wait "$on" || failed=1
    wait "$off" || failed=1
    if (( failed )); then echo "failed pair: $seed" >&2; exit 1; fi
  done
fi
