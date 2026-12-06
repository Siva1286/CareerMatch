
from rest_framework import serializers

from .models import (
    JobDescription,
    SimulationCandidate,
    SimulationJob,
    SimulationSkill,
    SimulationApplication,
    SimulationMatchResult,
    SimulationEvent,
)


class JobDescriptionSerializer(serializers.ModelSerializer):
    class Meta:
        model = JobDescription
        fields = "__all__"


class SimulationCandidateSerializer(serializers.ModelSerializer):
    class Meta:
        model = SimulationCandidate
        fields = "__all__"


class SimulationJobSerializer(serializers.ModelSerializer):
    class Meta:
        model = SimulationJob
        fields = "__all__"


class SimulationSkillSerializer(serializers.ModelSerializer):
    class Meta:
        model = SimulationSkill
        fields = "__all__"


class SimulationApplicationSerializer(serializers.ModelSerializer):
    class Meta:
        model = SimulationApplication
        fields = "__all__"


class SimulationMatchResultSerializer(serializers.ModelSerializer):
    class Meta:
        model = SimulationMatchResult
        fields = "__all__"


class SimulationEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = SimulationEvent
        fields = "__all__"
