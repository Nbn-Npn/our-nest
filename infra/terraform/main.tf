terraform {
  required_version = ">= 1.5.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.50"
    }
  }
}

provider "aws" {
  region = var.aws_region
}

variable "aws_region" {
  default = "us-east-1"
}

# AWS EKS Cluster for GuardianNet Microservices
resource "aws_eks_cluster" "guardian_eks" {
  name     = "guardian-net-cluster"
  role_arn = aws_iam_role.eks_cluster_role.arn
  version  = "1.30"

  vpc_config {
    subnet_ids = var.subnet_ids
  }
}

resource "aws_iam_role" "eks_cluster_role" {
  name = "guardian-net-eks-cluster-role"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRole"
      Effect = "Allow"
      Principal = { Service = "eks.amazonaws.com" }
    }]
  })
}

# ElastiCache Redis 7.2 Cluster for O(1) H3 Spatial Cache
resource "aws_elasticache_replication_group" "redis_h3_cluster" {
  replication_group_id       = "guardian-redis-h3"
  description                = "GuardianNet H3 Res-10 Spatial Redis Cluster"
  node_type                  = "cache.r6g.large"
  num_cache_clusters         = 3
  port                       = 6379
  automatic_failover_enabled = true
  engine_version             = "7.2"
}

# RDS Aurora PostgreSQL 16 + PostGIS
resource "aws_db_instance" "postgres_postgis" {
  identifier          = "guardian-postgres-postgis"
  engine              = "postgres"
  engine_version      = "16.2"
  instance_class      = "db.r6g.xlarge"
  allocated_storage   = 100
  db_name             = "guardian_net"
  username            = "guardian_admin"
  password            = var.db_password
  skip_final_snapshot = true
}

variable "db_password" {
  type      = string
  sensitive = true
  default   = "GuardianMasterSecure2026!"
}

variable "subnet_ids" {
  type    = list(string)
  default = ["subnet-0123456789abcdef0", "subnet-0123456789abcdef1"]
}
