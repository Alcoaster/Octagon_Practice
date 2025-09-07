'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class User extends Model {
    static associate(models) {
      User.belongsToMany(models.Group, { 
        through: 'UserGroup', 
        foreignKey: 'userId',
        as: 'groups'
      });
      User.hasMany(models.Task, { 
        foreignKey: 'userId',
        as: 'tasks'
      });
      User.hasMany(models.GroupRequest, { 
        foreignKey: 'userId',
        as: 'groupRequests'
      });
      User.hasMany(models.GroupRequest, {
        foreignKey: 'processedBy',
        as: 'processedRequests'
      });
      // Связь с текущей группой
      User.belongsTo(models.Group, {
        foreignKey: 'currentGroupId',
        as: 'currentGroup'
      });
    }
  }
  User.init({
    telegramId: { 
      type: DataTypes.BIGINT, 
      unique: true, 
      allowNull: false 
    },
    firstName: DataTypes.STRING,
    lastName: DataTypes.STRING,
    username: DataTypes.STRING,
    state: { 
      type: DataTypes.JSON, 
      defaultValue: {} 
    },
    currentGroupId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: 'Groups',
        key: 'id'
      }
    }
  }, {
    sequelize,
    modelName: 'User',
  });
  return User;
};