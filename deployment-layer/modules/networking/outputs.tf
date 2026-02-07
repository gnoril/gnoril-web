output "network_name" {
  value = google_compute_network.vpc.name
}

output "network_self_link" {
  value = google_compute_network.vpc.self_link
}

output "subnetwork_name" {
  value = google_compute_subnetwork.subnet.name
}

output "subnetwork_self_link" {
  value = google_compute_subnetwork.subnet.self_link
}

output "pod_range_name" {
  value = "gke-pods"
}

output "service_range_name" {
  value = "gke-services"
}

output "private_vpc_connection" {
  value = google_service_networking_connection.private_vpc_connection.id
}
