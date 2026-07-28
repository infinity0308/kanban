from django.urls import path
from . import views

app_name = 'boards'

urlpatterns = [
    path('', views.index, name='index'),
    path('api/state/<int:pk>/', views.board_state, name='board_state'),
    path('api/action/', views.api_action, name='api_action'),
]
